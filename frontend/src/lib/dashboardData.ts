"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useTabActive } from "@/lib/liveRefresh";

export type RangePreset = "today" | "7d" | "30d" | "custom";

export interface DashFilters {
  preset: RangePreset;
  from: string;
  to: string;
  campaignId: string;
  buyerId: string;
  provider: string;
  state: string;
}

export interface DashboardData {
  range: { from: string; to: string; hourly: boolean };
  health: {
    operational: boolean;
    api: "healthy" | "degraded";
    database: "healthy" | "degraded";
    rtbEngine: "healthy" | "degraded";
    providers: { name: string; status: "healthy" | "degraded" | "idle" }[];
    avgResponseMs: number;
    requestsPerMin: number;
    errorsPerMin: number;
  };
  totals: {
    leads: number;
    bidRequests: number;
    bidsReceived: number;
    winRate: number;
    qualifiedLeads: number;
    revenue: number;
    avgBid: number;
    rejectRate: number;
  };
  sales?: {
    sold: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  timeseries: { t: string; revenue: number; leads: number; wins: number }[];
  funnel: {
    leads: number;
    bidRequests: number;
    buyerResponses: number;
    validBids: number;
    winningBids: number;
    revenue: number;
  };
  buyers: {
    id: string;
    name: string;
    provider: string;
    requests: number;
    bids: number;
    wins: number;
    winRate: number;
    avgBid: number;
    revenue: number;
  }[];
  campaigns: {
    id: string;
    name: string;
    leads: number;
    qualified: number;
    bids: number;
    wins: number;
    revenue: number;
    winRate: number;
  }[];
  providers: {
    key: string;
    name: string;
    leads: number;
    bids: number;
    wins: number;
    revenue: number;
    status: "healthy" | "degraded" | "idle";
  }[];
  rejections: {
    reason: string;
    count: number;
    percent: number;
    buyers: { id: string; name: string; rejected: number; accepted: number; lastAt: string | null }[];
  }[];
  activity: {
    id: string;
    at: string;
    leadId: string;
    leadLabel: string;
    phone: string;
    campaign: string;
    buyer: string;
    bid: number | null;
    status: "WON" | "REJECTED" | "ERROR" | "BID";
    reason: string | null;
  }[];
  recentLeads: {
    id: string;
    at: string;
    label: string;
    phone: string;
    state: string;
    campaign: string;
    buyer: string | null;
    bid: number | null;
    status: "WON" | "REJECTED" | "OPEN";
  }[];
  options: {
    campaigns: { id: string; name: string }[];
    buyers: { id: string; name: string }[];
    providers: { key: string; name: string }[];
    states: string[];
  };
}

export const emptyFilters = (): DashFilters => {
  const today = new Date();
  const iso = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const start = new Date(today);
  start.setDate(start.getDate() - 29);
  return {
    preset: "7d",
    from: iso(start),
    to: iso(today),
    campaignId: "",
    buyerId: "",
    provider: "",
    state: "",
  };
};

function bounds(filters: DashFilters) {
  const now = new Date();
  if (filters.preset === "custom") {
    const from = new Date(`${filters.from}T00:00:00`);
    const to = new Date(`${filters.to}T23:59:59`);
    return {
      from: Number.isNaN(from.getTime()) ? new Date(now.getTime() - 86400000) : from,
      to: Number.isNaN(to.getTime()) ? now : to,
    };
  }
  const from = new Date(now);
  if (filters.preset === "today") {
    const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000);
    let year = pkt.getUTCFullYear();
    let month = pkt.getUTCMonth();
    let day = pkt.getUTCDate();
    const minutes = pkt.getUTCHours() * 60 + pkt.getUTCMinutes();
    if (minutes < 18 * 60 + 30) {
      const previous = new Date(Date.UTC(year, month, day - 1));
      year = previous.getUTCFullYear();
      month = previous.getUTCMonth();
      day = previous.getUTCDate();
    }
    const fromShift = new Date(Date.UTC(year, month, day, 13, 30, 0));
    return { from: fromShift, to: new Date(fromShift.getTime() + 24 * 60 * 60 * 1000) };
  }
  else if (filters.preset === "7d") {
    from.setDate(from.getDate() - 6);
    from.setHours(0, 0, 0, 0);
  } else {
    from.setDate(from.getDate() - 29);
    from.setHours(0, 0, 0, 0);
  }
  return { from, to: now };
}

export function dashboardQuery(filters: DashFilters) {
  const { from, to } = bounds(filters);
  const params = new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
    tzOffset: String(new Date().getTimezoneOffset()),
  });
  if (filters.campaignId) params.set("campaignId", filters.campaignId);
  if (filters.buyerId) params.set("buyerId", filters.buyerId);
  if (filters.provider) params.set("provider", filters.provider);
  if (filters.state) params.set("state", filters.state);
  return params.toString();
}

export function formatCount(n: number) {
  return (n || 0).toLocaleString("en-US");
}

export function formatMoney(n: number, digits = 2) {
  return (n || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPct(n: number) {
  return `${(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
}

export function formatClock(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function formatShortTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function bucketLabel(key: string, hourly: boolean, spanDays: number) {
  if (hourly) {
    const hour = Number(key.slice(11, 13));
    const hr = hour % 12 || 12;
    return `${hr}${hour >= 12 ? "p" : "a"}`;
  }
  const d = new Date(`${key}T12:00:00`);
  if (spanDays <= 7) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const dashboardCache = new Map<string, DashboardData>();
const dashboardInflight = new Map<string, Promise<DashboardData>>();

export function clearDashboardCache() {
  dashboardCache.clear();
}

export function prefetchDashboard(filters: DashFilters = emptyFilters()) {
  const query = dashboardQuery(filters);
  const key = filtersKey(filters);
  if (dashboardCache.has(key) || dashboardInflight.has(query)) return;
  const pending = apiRequest<DashboardData>(`/api/analytics/dashboard?${query}`)
    .then((res) => {
      dashboardCache.set(key, res);
      return res;
    })
    .finally(() => {
      dashboardInflight.delete(query);
    });
  dashboardInflight.set(query, pending);
}

function filtersKey(filters: DashFilters) {
  return [
    filters.preset,
    filters.preset === "custom" ? filters.from : "",
    filters.preset === "custom" ? filters.to : "",
    filters.campaignId,
    filters.buyerId,
    filters.provider,
    filters.state,
  ].join("|");
}

export function useDashboard(filters: DashFilters, pollMs = 8000) {
  const query = useMemo(() => dashboardQuery(filters), [filters]);
  const key = useMemo(() => filtersKey(filters), [filters]);
  const [data, setData] = useState<DashboardData | null>(() => dashboardCache.get(key) ?? null);
  const [loading, setLoading] = useState(() => !dashboardCache.has(key));
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const keyRef = useRef(key);
  keyRef.current = key;
  const active = useTabActive();

  const load = useCallback(
    async (silent: boolean) => {
      const requestKey = key;
      const cached = dashboardCache.get(requestKey);
      if (!silent && !cached) setLoading(true);
      try {
        let pending = dashboardInflight.get(query);
        if (!pending) {
          pending = apiRequest<DashboardData>(`/api/analytics/dashboard?${query}`).finally(() => {
            dashboardInflight.delete(query);
          });
          dashboardInflight.set(query, pending);
        }
        const res = await pending;
        dashboardCache.set(requestKey, res);
        if (keyRef.current !== requestKey) return;
        setData(res);
        setError(null);
        setUpdatedAt(new Date());
      } catch (err: any) {
        if (keyRef.current !== requestKey) return;
        if (!silent && !dashboardCache.get(requestKey)) setError(err?.message || "Could not load dashboard");
      } finally {
        if (keyRef.current === requestKey && !silent) setLoading(false);
      }
    },
    [query, key]
  );

  useEffect(() => {
    const cached = dashboardCache.get(key);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }
    if (!active) return;
    load(Boolean(cached));
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      load(true);
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [load, pollMs, key, active]);

  return { data, loading, error, updatedAt, refresh: () => load(false) };
}
