"use client";

import React, { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { clearTabCache, putCache, takeCache } from "@/lib/tabCache";
import { Loader2 } from "lucide-react";

interface Closer {
  id: string;
  name: string;
  email: string;
  active: boolean;
  role: string;
}

export function ClosersView() {
  const [closers, setClosers] = useState<Closer[]>(() => takeCache<Closer[]>("closers") ?? []);
  const [loading, setLoading] = useState(() => takeCache("closers") == null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [saving, setSaving] = useState(false);

  const loadClosers = () => {
    apiRequest<{ users: Closer[] }>("/api/users/closers")
      .then((res) => {
        setClosers(res.users);
        putCache("closers", res.users);
        setError(null);
      })
      .catch((err) => setError(err.message || "Could not load closers"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadClosers();
  }, []);

  const saveName = async (closer: Closer) => {
    const name = editingName.replace(/\s+/g, " ").trim();
    if (!name) return;
    setSaving(true);
    try {
      await apiRequest(`/api/users/closers/${closer.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      clearTabCache();
      setEditingId(null);
      setLoading(true);
      loadClosers();
    } catch (err: any) {
      setError(err.message || "Could not rename");
    } finally {
      setSaving(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const visible = closers.filter(
    (closer) => !needle || closer.name.toLowerCase().includes(needle) || closer.email.toLowerCase().includes(needle)
  );

  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">Closers</h1>
        <p className="text-xs text-slate-500 mt-1">
          Rename an agent or closer here. Their past sales stay attached to the new name. Passwords and sale decisions stay with the admin.
        </p>
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search an agent or closer"
        className="w-full max-w-md px-4 py-2.5 bg-white border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
      />
      {error && <div className="p-3 rounded-2xl bg-rose-50 text-rose-700 text-xs">{error}</div>}
      <div className="kukie-card-static overflow-hidden">
        {loading && closers.length === 0 ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-slate-700" />
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Name</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Rename</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((closer) => (
                <tr key={closer.id}>
                  <td className="px-5 py-3 font-semibold text-slate-900">
                    {editingId === closer.id ? (
                      <input
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        className="px-2 py-1 border border-slate-200 rounded-lg text-xs font-semibold w-44"
                      />
                    ) : (
                      closer.name
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600">{closer.email}</td>
                  <td className="px-5 py-3">
                    <span className={closer.active ? "text-emerald-700 font-bold" : "text-slate-400 font-bold"}>
                      {closer.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {editingId === closer.id ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => saveName(closer)}
                          disabled={saving}
                          className="px-3 py-1 rounded-lg bg-slate-900 text-white font-bold disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button onClick={() => setEditingId(null)} className="px-3 py-1 rounded-lg border border-slate-200 font-bold">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingId(closer.id);
                          setEditingName(closer.name);
                        }}
                        className="px-3 py-1 rounded-lg border border-slate-200 font-bold text-slate-700"
                      >
                        Rename
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
