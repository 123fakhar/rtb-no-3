"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, downloadApiFile } from "@/lib/api";
import { putCache, takeCache } from "@/lib/tabCache";
import { useLiveRefresh } from "@/lib/liveRefresh";
import { useAuth } from "@/context/AuthContext";
import { Loader2 } from "lucide-react";

interface SalesRow {
  name: string;
  email?: string;
  pending: number;
  approved: number;
  rejected: number;
  total: number;
}

interface SalesSummary {
  leads: number;
  sold: number;
  conversion: number;
  pending: number;
  approved: number;
  rejected: number;
}

type Range = "all" | "day" | "week" | "month" | "quarter" | "year";

const rangeLabel: Record<Range, string> = {
  all: "All",
  day: "Today",
  week: "This week",
  month: "This month",
  quarter: "Quarter",
  year: "Year",
};

const downloadRanges: Range[] = ["day", "week", "month", "quarter", "year", "all"];

export function SalesStatsView({ section = "all" }: { section?: "all" | "agents" | "closers" }) {
  const { isAdmin, isManager } = useAuth();
  const canDownload = isAdmin || isManager;
  const showAgents = section !== "closers";
  const showClosers = section !== "agents";
  const title = section === "agents" ? "Fronters" : section === "closers" ? "Closer sales" : "Sales";
  const [range, setRange] = useState<Range>("all");
  const [agents, setAgents] = useState<SalesRow[]>(() => takeCache<SalesRow[]>("sales-agents:all") ?? []);
  const [closers, setClosers] = useState<SalesRow[]>(() => takeCache<SalesRow[]>("sales-closers:all") ?? []);
  const [loading, setLoading] = useState(
    () => takeCache("sales-agents:all") == null && takeCache("sales-closers:all") == null
  );
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<SalesSummary | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const loadSales = useCallback((silent = false) => {
    const cachedAgents = takeCache<SalesRow[]>(`sales-agents:${range}`);
    const cachedClosers = takeCache<SalesRow[]>(`sales-closers:${range}`);
    if (!silent && (cachedAgents || cachedClosers)) {
      if (cachedAgents) setAgents(cachedAgents);
      if (cachedClosers) setClosers(cachedClosers);
      setLoading(false);
    } else if (!silent) setLoading(true);
    return apiRequest<{ agents: SalesRow[]; closers: SalesRow[]; summary?: SalesSummary }>(
      `/api/crm/sales-stats?range=${range}&tzOffset=${new Date().getTimezoneOffset()}`
    )
      .then((res) => {
        setAgents(res.agents);
        setClosers(res.closers);
        setSummary(res.summary ?? null);
        putCache(`sales-agents:${range}`, res.agents);
        putCache(`sales-closers:${range}`, res.closers);
        setError(null);
      })
      .catch((err) => setError(err.message || "Could not load sales"))
      .finally(() => setLoading(false));
  }, [range]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  useLiveRefresh(() => loadSales(true));

  const download = async (kind: "sales" | "no-pickup", downloadRange: Range = range) => {
    setDownloading(`${kind}:${downloadRange}`);
    try {
      const path = kind === "sales" ? "/api/crm/export" : "/api/crm/no-pickup/export";
      const fallback = kind === "sales" ? `sales-${downloadRange}.xlsx` : `no-pickup-${downloadRange}.xlsx`;
      await downloadApiFile(
        `${path}?range=${downloadRange}&tzOffset=${new Date().getTimezoneOffset()}`,
        fallback
      );
      setError(null);
    } catch (err: any) {
      setError(err.message || "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  const needle = query.trim().toLowerCase();
  const matches = (row: SalesRow) =>
    !needle || row.name.toLowerCase().includes(needle) || (row.email || "").toLowerCase().includes(needle);
  const matchedAgents = agents.filter((row) => matches(row) && (needle || row.total > 0));
  const matchedClosers = closers.filter((row) => matches(row) && (needle || row.total > 0));
  const visibleAgents = needle ? matchedAgents : matchedAgents.slice(0, 40);
  const visibleClosers = needle ? matchedClosers : matchedClosers.slice(0, 40);

  if (loading && agents.length === 0 && closers.length === 0) {
    return (
      <div className="p-16 flex justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-slate-700" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Accepted sheet rows are CRM approved. No-pickup rows are CRM rejected. Leads also include every lead a closer submits. The shift runs from 6:30 PM to 5:00 AM Pakistan time. The month runs from the 21st to the next 21st.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(rangeLabel) as Range[]).map((item) => (
            <button
              key={item}
              onClick={() => setRange(item)}
              className={`px-3 py-2 rounded-xl text-xs font-bold ${range === item ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200"}`}
            >
              {rangeLabel[item]}
            </button>
          ))}
        </div>
      </div>
      {canDownload && (
        <section className="kukie-card-static p-5 space-y-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Download sales</h2>
            <p className="text-xs text-slate-500 mt-1">Each file is built from the latest saved sales for that period.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {downloadRanges.map((item) => (
              <button
                key={`sales-${item}`}
                onClick={() => download("sales", item)}
                disabled={downloading !== null}
                className="px-3 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {downloading === `sales:${item}` ? "Downloading..." : `Download ${rangeLabel[item]}`}
              </button>
            ))}
            <button onClick={() => download("no-pickup", "all")} disabled={downloading !== null} className="px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold disabled:opacity-50">
              {downloading === "no-pickup:all" ? "Downloading..." : "Download no pickups"}
            </button>
          </div>
        </section>
      )}
      <label className="block">
        <span className="text-xs font-bold text-slate-500">
          {section === "agents" ? "Search a fronter" : section === "closers" ? "Search a closer" : "Search an agent or closer"}
        </span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name or username"
          className="mt-1 w-full max-w-md px-4 py-2.5 bg-white border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
      </label>
      {error && <div className="p-3 rounded-2xl bg-rose-50 text-rose-700 text-xs">{error}</div>}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {[
            { label: "Leads", value: String(summary.leads) },
            { label: "Sold", value: String(summary.sold) },
            { label: "Conversion", value: `${summary.conversion}%` },
            { label: "CRM pending", value: String(summary.pending) },
            { label: "CRM approved", value: String(summary.approved) },
            { label: "CRM rejected", value: String(summary.rejected) },
          ].map((card) => (
            <div key={card.label} className="kukie-card-static p-4">
              <div className="text-xs text-slate-500">{card.label}</div>
              <div className="mt-1 text-xl font-bold text-slate-900 font-mono">{card.value}</div>
            </div>
          ))}
        </div>
      )}
      {showAgents && (
        <StatsTable title="Agents" hint={needle || matchedAgents.length <= 40 ? "Fronters named on these sales. Closers are listed separately." : `Showing the top 40 of ${matchedAgents.length} fronters. Search to find anyone.`} rows={visibleAgents} empty={needle ? "No agent matches that search." : "No sales yet."} />
      )}
      {showClosers && (
        <StatsTable title="Closers" hint={needle || matchedClosers.length <= 40 ? "Closers with an RTB login who closed these sales." : `Showing the top 40 of ${matchedClosers.length} closers. Search to find anyone.`} rows={visibleClosers} showEmail empty={needle ? "No closer matches that search." : "No sales yet."} />
      )}
    </div>
  );
}

function StatsTable({
  title,
  hint,
  rows,
  showEmail,
  empty = "No sales yet.",
}: {
  title: string;
  hint: string;
  rows: SalesRow[];
  showEmail?: boolean;
  empty?: string;
}) {
  return (
    <section className="kukie-card-static overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100">
        <h2 className="text-sm font-extrabold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500 mt-1">{hint}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              <th className="px-5 py-3">Name</th>
              {showEmail && <th className="px-4 py-3">Username</th>}
              <th className="px-4 py-3 text-right">Pending</th>
              <th className="px-4 py-3 text-right">Accepted</th>
              <th className="px-4 py-3 text-right">Rejected</th>
              <th className="px-5 py-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={showEmail ? 6 : 5} className="px-5 py-8 text-slate-400">
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={`${row.name}-${row.email || ""}`}>
                  <td className="px-5 py-3 font-semibold text-slate-900">{row.name}</td>
                  {showEmail && <td className="px-4 py-3 font-mono text-slate-500">{row.email}</td>}
                  <td className="px-4 py-3 text-right font-mono text-amber-700">{row.pending}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700">{row.approved}</td>
                  <td className="px-4 py-3 text-right font-mono text-rose-700">{row.rejected}</td>
                  <td className="px-5 py-3 text-right font-mono font-bold text-slate-900">{row.total}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
