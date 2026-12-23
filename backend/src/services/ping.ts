import type { Campaign, Lead, RtbConfig } from "@prisma/client";
import { config as appConfig } from "../config";
import { HttpError } from "../lib/http";
import { prisma } from "../lib/prisma";
import { getProvider } from "../providers";
import { trackdriveDetailPairs } from "../providers/generic";
import type { ParamPair, ProviderResult } from "../providers/types";
import { reviewedBuyerBlocksForPhone } from "./sale";

/** Stop sending once this buyer has reached its billable cap for the buyer's local day. */
async function dailyBillableCapReason(rtbConfig: RtbConfig): Promise<string | null> {
  const extra = (rtbConfig.extra as Record<string, unknown>) ?? {};
  const cap = Number(extra.dailyBillableCap);
  if (!Number.isFinite(cap) || cap <= 0) return null;
  const hours = extra.hours && typeof extra.hours === "object" ? (extra.hours as { timezone?: unknown }) : null;
  const timeZone = typeof hours?.timezone === "string" && hours.timezone.trim() ? hours.timezone.trim() : "America/Los_Angeles";
  const start = zonedDayStart(timeZone);
  const [sold, approved] = await Promise.all([
    prisma.lead.findMany({
      where: { buyerId: rtbConfig.buyerId, status: "SOLD", updatedAt: { gte: start } },
      select: { phone: true },
    }),
    prisma.crmEntry.findMany({
      where: { buyerId: rtbConfig.buyerId, kind: "SALE", status: "APPROVED", reviewedAt: { gte: start } },
      select: { customerNumber: true },
    }),
  ]);
  const phones = new Set<string>();
  for (const row of sold) phones.add(row.phone.replace(/\D/g, "").slice(-10));
  for (const row of approved) phones.add(row.customerNumber.replace(/\D/g, "").slice(-10));
  if (phones.size < cap) return null;
  return `Daily cap reached (${cap} billables)`;
}

function zonedDayStart(timeZone: string, now = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const hour = parts.hour === "24" ? 0 : Number(parts.hour);
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second));
  const offset = localAsUtc - now.getTime();
  const midnightAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 0, 0, 0);
  return new Date(midnightAsUtc - offset);
}

/** Shown when an admin has already accepted this lead for the same buyer. */
export const ALREADY_SOLD_MESSAGE = "You already made a sale on this lead to this buyer";
export const ALREADY_SOLD_CODE = "ALREADY_SOLD";
export const ALREADY_REJECTED_MESSAGE = "This lead was already rejected for this buyer";
export const ALREADY_REJECTED_CODE = "ALREADY_REJECTED";
export const ALREADY_NO_PICKUP_MESSAGE = "This lead was already a no pickup for this buyer";
export const ALREADY_NO_PICKUP_CODE = "ALREADY_NO_PICKUP";

export interface PingInput {
  lead: Lead & { campaign: Campaign | null };
  rtbConfig: RtbConfig;
  agentId: string;
}

/** Execute a REAL buyer ping over HTTP and persist the genuine result. Never mocks fake numbers. */
export async function executePing(input: PingInput) {
  const { lead, rtbConfig, agentId } = input;

  const reviewed = await reviewedBuyerBlocksForPhone(lead.phone);
  const block = reviewed.find((entry) => entry.buyerId === rtbConfig.buyerId);
  if (block?.status === "APPROVED") {
    throw new HttpError(409, ALREADY_SOLD_MESSAGE, ALREADY_SOLD_CODE);
  }
  if (block?.reason === "NO_PICKUP") {
    throw new HttpError(409, ALREADY_NO_PICKUP_MESSAGE, ALREADY_NO_PICKUP_CODE);
  }
  if (block?.status === "REJECTED") {
    throw new HttpError(409, ALREADY_REJECTED_MESSAGE, ALREADY_REJECTED_CODE);
  }

  const adapter = getProvider(rtbConfig.provider);
  const capReason = await dailyBillableCapReason(rtbConfig);

  const started = Date.now();
  let result: ProviderResult;

  if (capReason) {
    result = {
      accepted: false,
      bid: null,
      trackingNumber: null,
      rejectReason: capReason,
      requestUrl: rtbConfig.baseUrl || "",
      requestBody: null,
      responseBody: { error: capReason },
      httpStatus: 429,
    };
  } else try {
    const built = adapter.buildRequest({
      provider: rtbConfig.provider,
      method: rtbConfig.method,
      baseUrl: rtbConfig.baseUrl,
      apiKey: rtbConfig.apiKey,
      params: (rtbConfig.params as unknown as ParamPair[]) ?? [],
      staticParams: (rtbConfig.staticParams as Record<string, string>) ?? {},
      headers: (rtbConfig.headers as Record<string, string>) ?? {},
      extra: (rtbConfig.extra as Record<string, unknown>) ?? {},
    campaignDefaults: ((rtbConfig as RtbConfig & { campaign?: { defaults?: Record<string, string> | null } | null }).campaign
      ?.defaults as Record<string, string>) ?? {},
      lead: { phone: lead.phone, zip: lead.zip, state: lead.state, details: detailRecord(lead.details) },
    });

    if (!built.url || !built.url.startsWith("http")) {
      result = {
        accepted: false,
        bid: null,
        trackingNumber: null,
        rejectReason: "Invalid or missing buyer endpoint URL",
        requestUrl: built.url || rtbConfig.baseUrl,
        requestBody: built.body ?? null,
        responseBody: { error: "No valid HTTP URL configured for buyer" },
        httpStatus: 400,
      };
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), appConfig.requestTimeoutMs);
      let httpStatus: number | null = null;
      let responseBody: unknown = null;

      try {
        const res = await fetch(built.url, {
          method: built.method,
          headers: built.headers,
          body: built.method === "POST" && built.body ? JSON.stringify(built.body) : undefined,
          signal: controller.signal,
        });
        httpStatus = res.status;
        const text = await res.text();
        try {
          responseBody = text ? JSON.parse(text) : null;
        } catch {
          responseBody = { raw: text.slice(0, 4000) };
        }
      } catch (networkErr: any) {
        httpStatus = null;
        responseBody = {
          error: "Network request failed",
          message: networkErr?.name === "AbortError" ? "Request timed out" : networkErr?.message || "Connection refused",
        };
      } finally {
        clearTimeout(timer);
      }

      if (responseBody && httpStatus !== null) {
        const interpreted = adapter.interpret(responseBody, httpStatus);
        result = {
          ...interpreted,
          requestUrl: built.url,
          requestBody: built.body ?? null,
          responseBody,
          httpStatus,
        };
      } else {
        // Real connection failure (no simulated fake success!)
        const errMsg = (responseBody as any)?.message || "Failed to connect to buyer endpoint";
        result = {
          accepted: false,
          bid: null,
          trackingNumber: null,
          rejectReason: errMsg,
          requestUrl: built.url,
          requestBody: built.body ?? null,
          responseBody: responseBody || { error: errMsg },
          httpStatus: 502,
        };
      }
    }
  } catch (err: any) {
    result = {
      accepted: false,
      bid: null,
      trackingNumber: null,
      rejectReason: err instanceof Error ? err.message : "Request failed",
      requestUrl: rtbConfig.baseUrl || "",
      requestBody: null,
      responseBody: { error: err?.message || "Execution exception" },
      httpStatus: 500,
    };
  }

  if (result.accepted && rtbConfig.provider === "trackdrive") {
    const posted = await postTrackdriveForwarding(
      (rtbConfig.extra as Record<string, unknown>) ?? {},
      lead,
      result.responseBody,
    );
    if (posted) {
      result.accepted = posted.accepted;
      result.bid = posted.bid ?? result.bid;
      result.trackingNumber = posted.trackingNumber;
      result.rejectReason = posted.accepted ? null : posted.rejectReason;
      result.responseBody = { ping: result.responseBody, post: posted.responseBody };
    }
  }

  const dialer = dialerNumberFromConfig((rtbConfig.extra as Record<string, unknown>) ?? {});
  if (result.accepted && dialer && (rtbConfig.provider === "nextgen" || !result.trackingNumber)) {
    result.trackingNumber = dialer;
  }

  const durationMs = Date.now() - started;

  const ping = await prisma.ping.create({
    data: {
      leadId: lead.id,
      buyerId: rtbConfig.buyerId,
      configId: rtbConfig.id,
      agentId,
      status: result.accepted ? "RESERVED" : "REJECTED",
      bid: result.bid,
      trackingNumber: result.trackingNumber,
      rejectReason: result.rejectReason,
      requestUrl: result.requestUrl.slice(0, 2000),
      requestBody: (result.requestBody as object) ?? undefined,
      responseBody: (result.responseBody as object) ?? undefined,
      httpStatus: result.httpStatus ?? 500,
      durationMs,
    },
    include: {
      buyer: true,
      config: { include: { campaign: true } },
    },
  });

  await prisma.rtbConfig.update({
    where: { id: rtbConfig.id },
    data: {
      totalCount: { increment: 1 },
      successCount: { increment: result.accepted ? 1 : 0 },
      lastTestedAt: new Date(),
    },
  });

  return ping;
}

/** Some TrackDrive webhooks only return the transfer number from the post. */
function detailRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const details: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "string" && item.trim()) details[key] = item.trim();
    else if (typeof item === "number" && Number.isFinite(item)) details[key] = String(item);
  }
  return details;
}

async function postTrackdriveForwarding(
  extra: Record<string, unknown>,
  lead: { phone: string; zip: string; state: string; details: unknown },
  pingBody: unknown,
): Promise<{ accepted: boolean; bid: number | null; trackingNumber: string | null; rejectReason: string | null; responseBody: unknown } | null> {
  const postEndpoint = typeof extra.postEndpoint === "string" ? extra.postEndpoint.trim() : "";
  if (!postEndpoint.startsWith("http")) return null;
  const body = (pingBody ?? {}) as Record<string, unknown>;
  const buyers = Array.isArray(body.buyers) ? (body.buyers as Record<string, unknown>[]) : [];
  const pingId =
    (typeof body.try_all_buyers_ping_id === "string" && body.try_all_buyers_ping_id) ||
    (typeof buyers[0]?.ping_id === "string" ? String(buyers[0].ping_id) : "");
  if (!pingId) return null;

  const digits = lead.phone.replace(/\D/g, "");
  const caller = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  const details = detailRecord(lead.details);
  const url = new URL(postEndpoint);
  url.searchParams.set("ping_id", pingId);
  if (caller.length === 10) url.searchParams.set("caller_id", caller);
  if (typeof extra.trafficSourceId === "string" && extra.trafficSourceId) {
    url.searchParams.set("traffic_source_id", extra.trafficSourceId);
  }
  if (typeof extra.postedTrackdriveNumber === "string" && extra.postedTrackdriveNumber) {
    url.searchParams.set("trackdrive_number", extra.postedTrackdriveNumber);
  }
  if (lead.zip) url.searchParams.set("zip", lead.zip.slice(0, 5));
  if (lead.state) url.searchParams.set("state", lead.state.trim().toUpperCase());
  for (const [key, value] of trackdriveDetailPairs(details)) {
    url.searchParams.set(key, value);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), appConfig.requestTimeoutMs);
  try {
    const res = await fetch(url, { method: "POST", signal: controller.signal });
    const text = await res.text();
    let responseBody: unknown = null;
    try {
      responseBody = text ? JSON.parse(text) : null;
    } catch {
      responseBody = { raw: text.slice(0, 4000) };
    }
    const posted = (responseBody ?? {}) as Record<string, unknown>;
    const accepted = res.status < 400 && posted.success !== false && posted.status !== "rejected";
    const forwarding =
      (typeof posted.forwarding_number === "string" && posted.forwarding_number) ||
      (typeof posted.forwarding_number_sip_address === "string" && posted.forwarding_number_sip_address) ||
      null;
    const offer = Array.isArray(posted.buyers) ? (posted.buyers[0] as Record<string, unknown> | undefined) : undefined;
    const payout = Number(offer?.offer_conversion_payout);
    const errors = Array.isArray(posted.errors) ? posted.errors.map(String).join("; ") : "";
    return {
      accepted: accepted && Boolean(forwarding),
      bid: Number.isFinite(payout) ? payout : null,
      trackingNumber: forwarding,
      rejectReason: accepted && forwarding ? null : errors || (typeof posted.status === "string" ? posted.status : "No transfer number"),
      responseBody,
    };
  } catch (err) {
    return {
      accepted: false,
      bid: null,
      trackingNumber: null,
      rejectReason: err instanceof Error ? err.message : "Post failed",
      responseBody: { error: "Post failed" },
    };
  } finally {
    clearTimeout(timer);
  }
}

/** TrackDrive caller-number bids reserve the campaign DID. That is the number to dial. */
function dialerNumberFromConfig(extra: Record<string, unknown>): string | null {
  const raw = String(extra.transferNumber || extra.did || extra.trackdriveNumber || extra.providerCampaignId || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return null;
}

/** Preview the URL a config would call for a lead, without sending anything. */
export function previewUrl(
  rtbConfig: RtbConfig,
  lead: { phone: string; zip: string; state: string },
  defaults: Record<string, string>
) {
  const adapter = getProvider(rtbConfig.provider);
  const built = adapter.buildRequest({
    provider: rtbConfig.provider,
    method: rtbConfig.method,
    baseUrl: rtbConfig.baseUrl,
    apiKey: rtbConfig.apiKey,
    params: (rtbConfig.params as unknown as ParamPair[]) ?? [],
    staticParams: (rtbConfig.staticParams as Record<string, string>) ?? {},
    headers: {},
    extra: (rtbConfig.extra as Record<string, unknown>) ?? {},
    campaignDefaults: defaults,
    lead,
  });
  return built.url;
}
