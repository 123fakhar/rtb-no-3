import { prisma } from "./prisma";
import { HttpError } from "./http";
import { displayName, personKey } from "./records";

const userSelect = { id: true, name: true, email: true, role: true, active: true, createdAt: true } as const;

function cleanName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Rename an agent or closer and move every sale stored under the old name.
 * Sales stats match people by name, so leaving the old name on history would hide those sales.
 */
export async function renamePortalPerson(userId: string, nextName: string) {
  const name = cleanName(nextName);
  const shown = displayName(name);
  if (!shown || name.length > 120) throw new HttpError(400, "Use the person's real name");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "Account not found");
  if (user.role !== "CLOSER" && user.role !== "AGENT") {
    throw new HttpError(400, "Only agents and closers can be renamed");
  }

  const others = await prisma.user.findMany({
    where: { id: { not: userId }, role: { in: ["CLOSER", "AGENT"] } },
    select: { name: true },
  });
  const oldKey = personKey(user.name);
  if (others.some((other) => personKey(other.name) === shown.key)) {
    throw new HttpError(409, "Another agent or closer already uses that name");
  }
  if (oldKey.length >= 3 && others.some((other) => personKey(other.name) === oldKey)) {
    throw new HttpError(409, "Another account shares this name, so the sales history cannot be moved");
  }

  if (user.name === name) {
    return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect });
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { name } });
    if (oldKey.length < 3) return;
    await tx.$executeRaw`
      UPDATE "CrmEntry"
      SET "closerName" = ${name}
      WHERE regexp_replace(lower(coalesce("closerName", '')), '[^a-z0-9]', '', 'g') = ${oldKey}
    `;
    await tx.$executeRaw`
      UPDATE "CrmEntry"
      SET "fronterName" = ${name}
      WHERE regexp_replace(lower(coalesce("fronterName", '')), '[^a-z0-9]', '', 'g') = ${oldKey}
    `;
  });

  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect });
}

/** A closer who is still signed in under the old name should submit under the current name. */
export async function closerNameForSubmit(userId: string, role: string, tokenName: string, submitted: string) {
  if (role !== "CLOSER" && role !== "AGENT") return submitted;
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!me?.name) return submitted;
  const submittedKey = personKey(submitted);
  if (submittedKey && (submittedKey === personKey(tokenName) || submittedKey === personKey(me.name))) return me.name;
  return submitted;
}
