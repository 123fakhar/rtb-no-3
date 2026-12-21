"use client";

import React, { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { clearTabCache, putCache, takeCache } from "@/lib/tabCache";
import { clearDashboardCache } from "@/lib/dashboardData";
import { useLiveRefresh } from "@/lib/liveRefresh";
import { useAuth } from "@/context/AuthContext";
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  RefreshCw,
  Plus,
} from "lucide-react";

interface CrmListViewProps {
  onNewSubmissionClick?: () => void;
  title?: string;
}

type CrmRange = "all" | "day" | "prev-week" | "week" | "month" | "quarter" | "year";

const crmRanges: { id: CrmRange; label: string }[] = [
  { id: "all", label: "All" },
  { id: "day", label: "Today" },
  { id: "prev-week", label: "Previous week" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "quarter", label: "Quarter" },
  { id: "year", label: "Year" },
];

function crmListCacheKey(page: number, search: string, status: string, range: string) {
  return `crm-list:${page}:${search}:${status}:${range}`;
}

export function CrmListView({
  onNewSubmissionClick,
  title = "CRM Submissions",
}: CrmListViewProps) {
  const { user, isAdmin, isManager } = useAuth();
  const seesPhone = user?.role === "ADMIN" || user?.role === "MANAGER";
  const canEdit = isAdmin || isManager;
  const [range, setRange] = useState<CrmRange>("all");
  const [entries, setEntries] = useState<any[]>(() => takeCache<{ entries: any[]; total: number }>(crmListCacheKey(1, "", "", "all"))?.entries ?? []);
  const [buyers, setBuyers] = useState<{ id: string; name: string }[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string; vertical?: string }[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [loading, setLoading] = useState(() => takeCache(crmListCacheKey(1, "", "", "all")) == null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(() => takeCache<{ entries: any[]; total: number }>(crmListCacheKey(1, "", "", "all"))?.total ?? 0);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const loadEntries = async (silent = false) => {
    const cacheKey = crmListCacheKey(page, debouncedSearch, statusFilter, range);
    const cached = takeCache<{ entries: any[]; total: number }>(cacheKey);
    if (cached) {
      setEntries(cached.entries);
      setTotal(cached.total);
      setLoading(false);
    } else if (!silent) setLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(page),
        limit: "50",
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(isAdmin && range !== "all" ? { range } : {}),
      });
      const res = await apiRequest<{ entries: any[]; pagination: { total: number; totalPages: number } }>(`/api/crm?${q.toString()}`);
      const totalRows = res.pagination?.total ?? res.entries.length;
      setEntries(res.entries);
      setTotal(totalRows);
      putCache(cacheKey, { entries: res.entries, total: totalRows });
    } catch (err) {
      console.error("Failed to load CRM entries:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    loadEntries();
  }, [debouncedSearch, statusFilter, page, range, isAdmin]);

  useLiveRefresh(() => loadEntries(true));

  useEffect(() => {
    if (!canEdit) return;
    apiRequest<{ buyers: { id: string; name: string; status?: string }[] }>("/api/buyers")
      .then((res) => setBuyers(res.buyers.filter((buyer) => buyer.status !== "INACTIVE").map((buyer) => ({ id: buyer.id, name: buyer.name }))))
      .catch(console.error);
    apiRequest<{ campaigns: { id: string; name: string; vertical?: string; active?: boolean }[] }>("/api/campaigns")
      .then((res) => setCampaigns(res.campaigns.filter((campaign) => campaign.active !== false)))
      .catch(console.error);
  }, [canEdit]);

  const handleAssignBuyer = async (id: string, buyerId: string) => {
    if (!buyerId) return;
    setActionLoadingId(id);
    try {
      await apiRequest(`/api/crm/${id}/buyer`, {
        method: "PATCH",
        body: JSON.stringify({ buyerId }),
      });
      clearTabCache();
      clearDashboardCache();
      await loadEntries();
    } catch (err: any) {
      alert(err.message || "Failed to save the buyer");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    setSavingEdit(true);
    setEditError(null);
    try {
      await apiRequest(`/api/crm/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          fronterName: String(form.get("fronterName") || "").trim(),
          closerName: String(form.get("closerName") || "").trim(),
          customerName: String(form.get("customerName") || "").trim(),
          customerNumber: String(form.get("customerNumber") || "").trim(),
          customerZip: String(form.get("customerZip") || "").trim(),
          customerEmail: String(form.get("customerEmail") || "").trim(),
          did: String(form.get("did") || "").trim(),
          campaignId: String(form.get("campaignId") || "") || null,
          buyerId: String(form.get("buyerId") || ""),
          comment: String(form.get("comment") || "").trim(),
        }),
      });
      clearTabCache();
      clearDashboardCache();
      setEditing(null);
      await loadEntries();
    } catch (err: any) {
      setEditError(err.message || "Could not save the CRM form");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReview = async (id: string, status: "APPROVED" | "REJECTED") => {
    setActionLoadingId(id);
    try {
      await apiRequest(`/api/crm/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      clearTabCache();
      clearDashboardCache();
      await loadEntries();
    } catch (err: any) {
      alert(err.message || "Failed to update review status");
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg bg-cyan-600 text-white flex items-center justify-center shadow-sm">
              <span className="text-xs font-bold font-mono">QA</span>
            </div>
            <span className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
              CRM QUALITY ASSURANCE
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isAdmin
              ? "All submissions with full phone numbers. Only an admin can accept or reject a sale. The month runs from the 21st to the next 21st."
              : seesPhone
              ? "Every closer's sales. You can see the numbers and edit a submitted CRM form. Only an admin can accept or reject a sale."
              : "Your customer submissions. First 3 digits are masked. Revenue is hidden."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search customer, agent..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-slate-200/90 text-xs rounded-xl pl-9 pr-3 py-2.5 w-52 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs font-medium"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="bg-white border border-slate-200/90 text-xs font-semibold rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending (Yellow)</option>
            <option value="APPROVED">Approved (Green)</option>
            <option value="REJECTED">Rejected (Red)</option>
          </select>

          <button
            onClick={() => loadEntries()}
            className="p-2.5 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 text-slate-600 shadow-2xs transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {onNewSubmissionClick && (
            <button
              onClick={onNewSubmissionClick}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs tracking-wider uppercase font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Entry</span>
            </button>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          {crmRanges.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setRange(item.id);
                setPage(1);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-bold ${range === item.id ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* CRM Submissions Table */}
      <div className="kukie-card-static overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th className="py-3.5 px-4">Agent Name</th>
                <th className="py-3.5 px-4">Customer Name</th>
                <th className="py-3.5 px-4">
                  Customer Phone
                  {!seesPhone && <span className="ml-1 text-[10px] text-blue-600 font-bold">(Masked)</span>}
                </th>
                <th className="py-3.5 px-3">ZIP</th>
                <th className="py-3.5 px-4">DID</th>
                <th className="py-3.5 px-4">Campaign &amp; Vertical</th>
                <th className="py-3.5 px-4">Buyer</th>
                <th className="py-3.5 px-4">Closer</th>
                <th className="py-3.5 px-5">Status</th>
                <th className="py-3.5 px-4">Comment</th>
                <th className="py-3.5 px-4 text-right">{isAdmin ? "Admin QA Actions" : canEdit ? "Edit" : "Submitted"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && entries.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading CRM leads...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400">
                    <p className="text-sm font-semibold text-slate-600">No CRM records found</p>
                    <p className="text-xs text-slate-400 mt-1">Submit a customer record to begin QA review.</p>
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const isPending = entry.status === "PENDING";
                  const isSold = entry.status === "SOLD" || entry.status === "APPROVED";
                  const isRejected = entry.status === "REJECTED";
                  const isActionLoading = actionLoadingId === entry.id;

                  return (
                    <tr key={entry.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {entry.fronterName}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {entry.customerName}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap">
                        <span
                          className={
                            seesPhone
                              ? "text-blue-600"
                              : "text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200"
                          }
                        >
                          {entry.customerNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-600">{entry.customerZip}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {entry.did || "—"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-bold text-slate-800 block">
                          {entry.campaignName}
                        </span>
                        <span className="text-[10px] text-slate-400">{entry.vertical}</span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {entry.buyerId ? (
                          <span className="font-semibold text-slate-800">{entry.buyerName}</span>
                        ) : isAdmin && isPending ? (
                          <select
                            defaultValue=""
                            disabled={isActionLoading}
                            onChange={(e) => handleAssignBuyer(entry.id, e.target.value)}
                            className="bg-white border border-amber-300 text-[11px] font-semibold rounded-lg px-2 py-1.5 text-slate-700"
                          >
                            <option value="">Choose buyer</option>
                            {buyers.map((buyer) => (
                              <option key={buyer.id} value={buyer.id}>
                                {buyer.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-semibold text-slate-700">{entry.did || "—"}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <div className="w-5 h-5 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-[10px]">
                            {entry.agentName.slice(0, 1)}
                          </div>
                          <span className="font-semibold text-slate-800">{entry.agentName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        {isPending && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/70">
                            <Clock className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        )}
                        {isSold && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{entry.status === "SOLD" ? "Sold" : "Approved"}</span>
                          </span>
                        )}
                        {isRejected && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/70">
                            <XCircle className="w-3 h-3" />
                            <span>Rejected</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 min-w-[16rem] max-w-md whitespace-normal break-words text-slate-700 text-xs">
                        {entry.comment?.trim() ? entry.comment : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isAdmin ? (
                          <div className="flex items-center justify-end gap-1.5">
                            {entry.editable && (
                              <button
                                onClick={() => {
                                  setEditError(null);
                                  setEditing(entry);
                                }}
                                className="px-2.5 py-1 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200/70 rounded-lg text-xs font-bold"
                              >
                                Edit
                              </button>
                            )}
                            {isPending && !entry.buyerId ? (
                              <span className="text-[11px] font-semibold text-amber-700">Choose the buyer first</span>
                            ) : isPending ? (
                              <>
                                <button
                                  onClick={() => handleReview(entry.id, "APPROVED")}
                                  disabled={isActionLoading}
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200/70 rounded-lg text-xs font-bold transition-all disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handleReview(entry.id, "REJECTED")}
                                  disabled={isActionLoading}
                                  className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200/70 rounded-lg text-xs font-bold transition-all disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            ) : entry.buyerId ? (
                              <button
                                onClick={() =>
                                  handleReview(
                                    entry.id,
                                    isSold ? "REJECTED" : "APPROVED"
                                  )
                                }
                                disabled={isActionLoading}
                                className="text-xs font-semibold text-slate-500 hover:text-blue-600 underline"
                              >
                                Change to {entry.status === "APPROVED" ? "Rejected" : "Approved"}
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-slate-400">Recorded</span>
                            )}
                          </div>
                        ) : canEdit && entry.editable ? (
                          <button
                            onClick={() => {
                              setEditError(null);
                              setEditing(entry);
                            }}
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200/70 rounded-lg text-xs font-bold"
                          >
                            Edit
                          </button>
                        ) : (
                          <span className="text-slate-400 font-mono text-[11px]">
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
          <span>{total === 0 ? "0 records" : `Page ${page} · ${total} records`}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || page * 50 >= total}
              onClick={() => setPage((current) => current + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="bg-white rounded-3xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Edit CRM form</h2>
                <p className="text-xs text-slate-500 mt-1">Correct the closer submission. Accepting or rejecting the sale stays with admin.</p>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="text-xs font-bold text-slate-500">Close</button>
            </div>
            {editError && <div className="p-3 rounded-2xl bg-rose-50 text-rose-700 text-xs">{editError}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <EditField label="Agent Name" name="fronterName" defaultValue={editing.fronterName} required />
              <EditField label="Closer Name" name="closerName" defaultValue={editing.closerName} required />
              <EditField label="Customer Name" name="customerName" defaultValue={editing.customerName} required />
              <EditField label="Customer Number" name="customerNumber" defaultValue={editing.customerNumber} required />
              <EditField label="ZIP" name="customerZip" defaultValue={editing.customerZip} required />
              <EditField label="Email" name="customerEmail" defaultValue={editing.customerEmail || ""} />
              <EditField label="DID" name="did" defaultValue={editing.did || ""} />
              <label className="block">
                <span className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Buyer</span>
                <select name="buyerId" defaultValue={editing.buyerId || ""} required className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
                  <option value="">Select the buyer</option>
                  {buyers.map((buyer) => (
                    <option key={buyer.id} value={buyer.id}>{buyer.name}</option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Campaign</span>
                <select name="campaignId" defaultValue={editing.campaignId || ""} className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
                  <option value="">Select the campaign</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Comment</span>
                <textarea name="comment" defaultValue={editing.comment || ""} rows={3} className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs" />
              </label>
            </div>
            <button type="submit" disabled={savingEdit} className="btn-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50">
              {savingEdit ? "Saving..." : "Save changes"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function EditField({ label, name, defaultValue, required }: { label: string; name: string; defaultValue: string; required?: boolean }) {
  return (
    <label className="block">
      <span className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">{label}</span>
      <input name={name} defaultValue={defaultValue} required={required} className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs" />
    </label>
  );
}
