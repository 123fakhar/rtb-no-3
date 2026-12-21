const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const shiftStart = new Date("2026-12-21T13:30:00.000Z");
  const [salesBook, latest, todayBook, pendingToday, pendingAll, approvedToday] = await Promise.all([
    prisma.crmEntry.count({ where: { kind: "SALE", pingId: null, buyerId: null, status: "APPROVED" } }),
    prisma.crmEntry.findFirst({
      where: { kind: "SALE", pingId: null, buyerId: null },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.crmEntry.count({
      where: { kind: "SALE", pingId: null, buyerId: null, status: "APPROVED", createdAt: { gte: shiftStart } },
    }),
    prisma.crmEntry.count({ where: { kind: "SALE", status: "PENDING", createdAt: { gte: shiftStart } } }),
    prisma.crmEntry.count({ where: { kind: "SALE", status: "PENDING" } }),
    prisma.crmEntry.count({ where: { kind: "SALE", status: "APPROVED", createdAt: { gte: shiftStart } } }),
  ]);
  console.log(JSON.stringify({
    salesBook,
    latestBook: latest ? latest.createdAt.toISOString() : null,
    todayBook,
    pendingToday,
    pendingAll,
    approvedToday,
  }));
}

main().finally(() => prisma.$disconnect());
