import { Prisma } from "@prisma/client";
import { periodStart } from "./pkt";

/** Rows copied from the sales workbook. They are sales, not CRM decisions. */
export const salesBookWhere: Prisma.CrmEntryWhereInput = {
  kind: "SALE",
  pingId: null,
  buyerId: null,
  status: "APPROVED",
};

/** CRM forms a person submitted or a manager reviewed. Buyer blocks stay out. */
export const crmReviewWhere: Prisma.CrmEntryWhereInput = {
  kind: "SALE",
  AND: [
    { OR: [{ pingId: null }, { pingId: { not: "sheet-import" } }] },
    { NOT: salesBookWhere },
  ],
};

export const recordedSaleWhere: Prisma.CrmEntryWhereInput = {
  OR: [salesBookWhere, { AND: [crmReviewWhere, { status: "APPROVED" }] }],
};

/** No-pickup workbook rows. They count as rejected history, not as new sales. */
export const noPickupWhere: Prisma.CrmEntryWhereInput = {
  pingId: "sheet-import",
  kind: "SALE",
  status: "REJECTED",
};

/**
 * Sales sheet, CRM reviews, and no-pickup rejections. Buyer-level sold blocks stay out.
 * Fetch every sale, then keep rows with isPortalStat. A Prisma `pingId: { not: "sheet-import" }`
 * filter also drops rows whose ping id is null, which hides the whole sales workbook.
 */
export function portalStatsWhere(_from: Date | null): Prisma.CrmEntryWhereInput {
  return { kind: "SALE" };
}

export function isPortalStat(entry: { pingId?: string | null; status: string }) {
  if (entry.pingId !== "sheet-import") return true;
  return entry.status === "REJECTED";
}

export function isNoPickup(entry: { pingId?: string | null; status: string; kind?: string | null }) {
  if (entry.kind === "NO_PICKUP") return true;
  return entry.pingId === "sheet-import" && entry.status === "REJECTED";
}

/** Closer no-pickup forms and the no-pickup workbook. */
export const noPickupHistoryWhere: Prisma.CrmEntryWhereInput = {
  OR: [{ kind: "NO_PICKUP" }, noPickupWhere],
};

export function isEditableCrmForm(entry: { kind?: string | null; pingId?: string | null; buyerId?: string | null; status: string }) {
  if (entry.kind === "NO_PICKUP") return false;
  if (entry.pingId === "sheet-import") return false;
  return !isSalesBook(entry);
}

export function isSalesBook(entry: { pingId?: string | null; buyerId?: string | null; status: string }) {
  return entry.pingId == null && entry.buyerId == null && entry.status === "APPROVED";
}

function salePhone(value: string | null | undefined) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

type SaleStamp = {
  customerNumber?: string | null;
  createdAt: Date;
  status: string;
  pingId?: string | null;
  buyerId?: string | null;
};

/**
 * The sales workbook is the sale of record. A CRM approval for the same phone
 * within a day is that same sale, so it stays approved in CRM without being counted twice.
 */
export function withoutSheetDuplicates<T extends SaleStamp>(entries: T[]): T[] {
  const bookTimes = new Map<string, number[]>();
  for (const entry of entries) {
    if (!isSalesBook(entry)) continue;
    const phone = salePhone(entry.customerNumber);
    if (!phone) continue;
    const list = bookTimes.get(phone) || [];
    list.push(entry.createdAt.getTime());
    bookTimes.set(phone, list);
  }
  const day = 24 * 60 * 60 * 1000;
  return entries.filter((entry) => {
    if (isSalesBook(entry) || entry.status !== "APPROVED") return true;
    const times = bookTimes.get(salePhone(entry.customerNumber));
    if (!times) return true;
    const when = entry.createdAt.getTime();
    return !times.some((time) => Math.abs(time - when) <= day);
  });
}

export function personKey(value: string | null | undefined) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** A record belongs to a current account when that account submitted it or the sheet used the same name. */
export function recordBelongsTo(
  entry: { agentId?: string | null; closerName?: string | null; fronterName?: string | null },
  user: { id: string; name: string }
) {
  if (entry.agentId === user.id) return true;
  const key = personKey(user.name);
  if (key.length < 3) return false;
  return personKey(entry.closerName) === key || personKey(entry.fronterName) === key;
}

const SKIP_NAMES = new Set(["sheetimport", "unknown", "unknownagent", "agentname", "na", "none", "closer", "agent"]);

export function displayName(value: string | null | undefined) {
  const name = String(value || "").replace(/\s+/g, " ").trim();
  const key = personKey(name);
  if (key.length < 3 || SKIP_NAMES.has(key) || /^closer\d+$/.test(key) || /^agent\d+$/.test(key)) return null;
  return { key, name };
}

export function entryWhen(entry: { pingId?: string | null; createdAt: Date; reportedAt?: Date | null }) {
  return entry.pingId === "sheet-import" ? entry.reportedAt ?? null : entry.createdAt;
}

/** The business day that started 14 Pakistan days ago, at 6:00 PM. */
export function twoWeekStart(now = new Date()) {
  return new Date(periodStart("day", now).getTime() - 14 * 24 * 60 * 60 * 1000);
}

type HistoryRow = {
  fronterName?: string | null;
  closerName?: string | null;
  status: string;
  pingId?: string | null;
  createdAt: Date;
  reportedAt?: Date | null;
};

export type PersonStat = {
  name: string;
  email: string;
  pending: number;
  approved: number;
  rejected: number;
  total: number;
};

function statusOf(status: string): "pending" | "approved" | "rejected" {
  if (status === "PENDING") return "pending";
  if (status === "REJECTED") return "rejected";
  return "approved";
}

type PortalUser = { id: string; name: string; email: string; active?: boolean };

function addStatus(stat: PersonStat, status: string) {
  stat[statusOf(status)] += 1;
  stat.total += 1;
}

/**
 * Agents are the fronters named on the sale. Closers are the RTB logins who closed it.
 * A closer account is not listed as an agent, even when that closer submitted the CRM form.
 */
export function rosterForPortalUsers(
  entries: Array<HistoryRow & { agentId?: string | null }>,
  users: PortalUser[],
  options?: { includeEmpty?: boolean }
) {
  const current = users.filter((user) => user.active !== false && displayName(user.name));
  const closerKeys = new Set(users.map((user) => personKey(user.name)).filter((key) => key.length >= 3));

  const agents = new Map<string, PersonStat>();
  for (const entry of entries) {
    const shown = displayName(entry.fronterName);
    if (!shown || closerKeys.has(shown.key)) continue;
    const stat = agents.get(shown.key) ?? { name: shown.name, email: "", pending: 0, approved: 0, rejected: 0, total: 0 };
    if (shown.name.length > stat.name.length) stat.name = shown.name;
    addStatus(stat, entry.status);
    agents.set(shown.key, stat);
  }

  const closers = current.map((user) => {
    const stat: PersonStat = { name: user.name, email: user.email, pending: 0, approved: 0, rejected: 0, total: 0 };
    for (const entry of entries) {
      if (personKey(entry.closerName) !== personKey(user.name)) continue;
      addStatus(stat, entry.status);
    }
    return stat;
  });

  const people = current.map((user) => {
    const stat: PersonStat = { name: user.name, email: user.email, pending: 0, approved: 0, rejected: 0, total: 0 };
    for (const entry of entries) {
      if (!recordBelongsTo(entry, user)) continue;
      addStatus(stat, entry.status);
    }
    return stat;
  });

  const visible = (rows: PersonStat[], keepEmpty: boolean) =>
    rows
      .filter((row) => keepEmpty || row.total > 0)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return {
    agents: visible([...agents.values()], false),
    closers: visible(closers, Boolean(options?.includeEmpty)),
    people: visible(people, Boolean(options?.includeEmpty)),
  };
}

