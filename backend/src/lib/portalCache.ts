import { prisma } from "./prisma";
import { isPortalStat, portalStatsWhere, withoutSheetDuplicates } from "./records";

export type PortalEntry = {
  fronterName: string;
  closerName: string;
  customerNumber: string;
  status: string;
  buyerId: string | null;
  pingId: string | null;
  createdAt: Date;
  reportedAt: Date | null;
  agentId: string;
};

const TTL_MS = 20_000;

let cache: { at: number; rows: PortalEntry[] } | null = null;
let inflight: Promise<PortalEntry[]> | null = null;

export function clearPortalCache() {
  cache = null;
}

/** One shared read of sales history. Sales stats, CRM analytics, and closer reports reuse it. */
export async function loadPortalEntries() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.rows;
  if (inflight) return inflight;
  inflight = prisma.crmEntry
    .findMany({
      where: portalStatsWhere(null),
      select: {
        fronterName: true,
        closerName: true,
        customerNumber: true,
        status: true,
        buyerId: true,
        pingId: true,
        createdAt: true,
        reportedAt: true,
        agentId: true,
      },
    })
    .then((rows) => {
      const counted = withoutSheetDuplicates(rows.filter(isPortalStat));
      cache = { at: Date.now(), rows: counted };
      return counted;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
