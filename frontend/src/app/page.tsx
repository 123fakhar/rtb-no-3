"use client";

import React, { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Sidebar } from "@/components/Sidebar";
import { DashboardView } from "@/components/DashboardView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { CampaignsView } from "@/components/CampaignsView";
import { BuyersView } from "@/components/BuyersView";
import { LeadsView } from "@/components/LeadsView";
import { SubmitLeadView } from "@/components/SubmitLeadView";
import { AcaFormView } from "@/components/AcaFormView";
import { LeadBuyerRouting } from "@/components/LeadBuyerRouting";
import { TransactionsView } from "@/components/TransactionsView";
import { CrmFormView } from "@/components/CrmFormView";
import { CrmListView } from "@/components/CrmListView";
import { ProvidersView } from "@/components/ProvidersView";
import { RejectionsView } from "@/components/RejectionsView";
import { ReportsView } from "@/components/ReportsView";
import { CrmAnalyticsView } from "@/components/CrmAnalyticsView";
import { UsersView } from "@/components/UsersView";
import { AgentPerformanceView } from "@/components/AgentPerformanceView";
import { SalesStatsView } from "@/components/SalesStatsView";
import { ClosersView } from "@/components/ClosersView";
import { AccountView } from "@/components/AccountView";
import { NoPickupFormView } from "@/components/NoPickupFormView";
import { NoPickupListView } from "@/components/NoPickupListView";
import { CloserReportView } from "@/components/CloserReportView";
import { ManagerCampaignsView } from "@/components/ManagerCampaignsView";
import { PerformanceCharts } from "@/components/PerformanceCharts";
import { BrandLogo } from "@/components/BrandLogo";
import { DuroodPopup } from "@/components/DuroodPopup";
import { IshaPrayerPopup } from "@/components/IshaPrayerPopup";
import { TabPane } from "@/components/TabPane";
import { apiRequest } from "@/lib/api";
import { emptyFilters, prefetchDashboard } from "@/lib/dashboardData";
import { putCache, takeCache } from "@/lib/tabCache";
import { Loader2, ArrowRight } from "lucide-react";

type AppView = { tab: string; leadId: string | null };

function defaultTab(role: string | undefined) {
  if (role === "CLOSER" || role === "AGENT") return "submit-lead";
  if (role === "MANAGER") return "performance";
  return "dashboard";
}

function tabAllowed(tab: string, role: string | undefined) {
  const shared = ["submit-lead", "aca", "my-leads", "submit-crm"];
  if (shared.includes(tab)) return true;
  if (role === "ADMIN") {
    return [
      "dashboard",
      "analytics",
      "leads",
      "bids",
      "buyers",
      "campaigns",
      "providers",
      "rejections",
      "reports",
      "crm",
      "sales-stats",
      "no-pickups",
      "crm-analytics",
      "settings",
    ].includes(tab);
  }
  if (role === "MANAGER") return ["leads", "sales", "fronters", "closer-stats", "sales-stats", "performance", "campaigns", "closers"].includes(tab);
  return ["my-performance", "my-sales", "submit-no-pickup"].includes(tab);
}

function sameUrl() {
  return window.location.pathname + window.location.search;
}

export default function HomePage() {
  const { user, token, loading, login, isAdmin, isManager } = useAuth();
  const [currentTab, setCurrentTab] = useState<string>("dashboard");
  const [selectedRoutingLeadId, setSelectedRoutingLeadId] = useState<string | null>(null);
  const viewRef = React.useRef<AppView>({ tab: "dashboard", leadId: null });
  const indexRef = React.useRef(0);
  const roleRef = React.useRef<string | undefined>(undefined);
  const bootedRef = React.useRef(false);

  const showView = (view: AppView) => {
    viewRef.current = view;
    setCurrentTab(view.tab);
    setSelectedRoutingLeadId(view.leadId);
  };

  const writeHistory = (view: AppView, index: number, mode: "push" | "replace", guard = false) => {
    const payload = {
      ...(window.history.state || {}),
      rtb: view,
      rtbIndex: index,
      rtbGuard: guard,
    };
    if (mode === "push") window.history.pushState(payload, "", sameUrl());
    else window.history.replaceState(payload, "", sameUrl());
  };

  const goToTab = (tab: string) => {
    if (viewRef.current.tab === tab && !viewRef.current.leadId) return;
    const view = { tab, leadId: null };
    indexRef.current += 1;
    showView(view);
    writeHistory(view, indexRef.current, "push");
  };

  const openRoutingLead = (leadId: string, tab = viewRef.current.tab) => {
    if (viewRef.current.leadId === leadId && viewRef.current.tab === tab) return;
    const view = { tab, leadId };
    indexRef.current += 1;
    showView(view);
    writeHistory(view, indexRef.current, "push");
  };

  const closeRoutingLead = () => {
    const state = window.history.state as { rtb?: AppView; rtbIndex?: number } | null;
    if (state?.rtb?.leadId && (state.rtbIndex ?? 0) > 0) {
      window.history.back();
      return;
    }
    const view = { tab: viewRef.current.tab, leadId: null };
    showView(view);
    writeHistory(view, state?.rtbIndex ?? indexRef.current, "replace");
  };

  React.useEffect(() => {
    const onPopState = () => {
      const state = window.history.state as { rtb?: AppView; rtbIndex?: number; rtbGuard?: boolean } | null;
      if (!state?.rtb || state.rtbGuard) {
        // Stay in this tab. Leaving the app history is what was opening the previous page elsewhere.
        if (state?.rtbGuard) window.history.go(1);
        else writeHistory(viewRef.current, indexRef.current, "push");
        return;
      }
      const role = roleRef.current;
      const view = tabAllowed(state.rtb.tab, role)
        ? { tab: state.rtb.tab, leadId: state.rtb.leadId ?? null }
        : { tab: defaultTab(role), leadId: null };
      indexRef.current = state.rtbIndex ?? indexRef.current;
      showView(view);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      if (event.key === "ArrowLeft") window.history.back();
      else window.history.forward();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Login form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!user?.role || !token) return;
    const tz = String(new Date().getTimezoneOffset());
    if (user.role === "ADMIN") prefetchDashboard(emptyFilters());
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const jobs: Array<() => Promise<unknown>> = [];
      const warmJob = (path: string, key: string, pick: (res: any) => unknown) => {
        jobs.push(() => {
          if (cancelled || takeCache(key) != null) return Promise.resolve();
          return apiRequest(path).then((res) => putCache(key, pick(res))).catch(() => undefined);
        });
      };
      if (user.role === "ADMIN") {
        jobs.push(() => apiRequest(`/api/crm/sales-stats?range=all&tzOffset=${tz}`).then((res) => {
          putCache("sales-agents:all", res.agents);
          putCache("sales-closers:all", res.closers);
        }).catch(() => undefined));
        warmJob("/api/crm/analytics", "crm-analytics", (res) => res);
        warmJob("/api/crm?page=1&limit=50", "crm-list:1:::all", (res) => ({
          entries: res.entries,
          total: res.pagination?.total ?? res.entries.length,
        }));
        warmJob("/api/crm/no-pickup", "no-pickups", (res) => res.entries);
        warmJob("/api/buyers", "buyers", (res) => res.buyers);
        warmJob("/api/campaigns", "campaigns", (res) => res.campaigns);
        warmJob("/api/users", "users", (res) => res.users);
        warmJob("/api/leads?page=1&limit=25", `leads:${user.id}:1:`, (res) => ({
          leads: res.leads,
          totalPages: res.pagination?.totalPages || 1,
        }));
      } else if (user.role === "MANAGER") {
        warmJob(`/api/crm/trends?tzOffset=${tz}`, "trends:all::::", (res) => res);
        jobs.push(() => apiRequest(`/api/crm/sales-stats?range=all&tzOffset=${tz}`).then((res) => {
          putCache("sales-agents:all", res.agents);
          putCache("sales-closers:all", res.closers);
        }).catch(() => undefined));
        warmJob("/api/crm?page=1&limit=50", "crm-list:1:::all", (res) => ({
          entries: res.entries,
          total: res.pagination?.total ?? res.entries.length,
        }));
        warmJob("/api/leads?page=1&limit=25", `leads:${user.id}:1:`, (res) => ({
          leads: res.leads,
          totalPages: res.pagination?.totalPages || 1,
        }));
      } else {
        warmJob(`/api/crm/my-sales?range=day&tzOffset=${tz}`, "my-sales:day", (res) => res);
        warmJob("/api/analytics/me", "my-performance", (res) => res.performance);
      }
      void jobs.reduce<Promise<void>>((chain, job) => chain.then(() => job()).then(() => undefined), Promise.resolve());
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user?.role, user?.id, token]);

  React.useEffect(() => {
    if (!user?.role) return;
    const previousRole = roleRef.current;
    roleRef.current = user.role;
    const saved = window.history.state as { rtb?: AppView; rtbIndex?: number; rtbGuard?: boolean } | null;
    if (!bootedRef.current && saved?.rtb && !saved.rtbGuard && tabAllowed(saved.rtb.tab, user.role)) {
      bootedRef.current = true;
      indexRef.current = saved.rtbIndex ?? 0;
      showView({ tab: saved.rtb.tab, leadId: saved.rtb.leadId ?? null });
      return;
    }
    if (bootedRef.current && previousRole === user.role) return;
    if (bootedRef.current && tabAllowed(viewRef.current.tab, user.role)) return;
    bootedRef.current = true;
    const view = { tab: defaultTab(user.role), leadId: null };
    indexRef.current = 0;
    showView(view);
    writeHistory(view, 0, "replace", true);
    writeHistory(view, 0, "push");
  }, [user?.role]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      await login(loginEmail, loginPassword);
    } catch (err: any) {
      setLoginError(err.message || "Invalid credentials");
    } finally {
      setLoginLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center kukie-bg">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-9 h-9 animate-spin text-blue-600" />
          <span className="text-xs font-bold text-slate-500 tracking-widest uppercase">
            Initializing RTB Platform...
          </span>
        </div>
      </div>
    );
  }

  // Not logged in: Show modern Kukie.io style login screen
  if (!token || !user) {
    return (
      <div className="min-h-screen kukie-bg flex items-center justify-center p-4">
        <div className="kukie-card p-8 sm:p-10 max-w-md w-full border border-slate-200/80">
          <BrandLogo subtitle="SECURE ENTERPRISE ACCESS" />

          <div className="text-center mb-6">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Sign In to RTB Portal
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Real-time bidding, buyer routing & CRM lead distribution
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs text-center font-medium">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Email Address
              </label>
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50/60 border border-slate-200/90 rounded-2xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">
                Password
              </label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50/60 border border-slate-200/90 rounded-2xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="btn-primary w-full py-3 text-xs rounded-2xl flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loginLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              <span>Sign In to Workspace</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen kukie-bg flex relative">
      <DuroodPopup />
      <IshaPrayerPopup />
      {/* Sidebar */}
      <Sidebar currentTab={currentTab} onTabChange={goToTab} />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto min-h-screen pb-20 bg-[#f5f6f8]">
        <div>
          {isAdmin && (
            <TabPane tab="dashboard" current={currentTab}>
              <DashboardView onOpenLead={openRoutingLead} onNavigate={goToTab} />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="analytics" current={currentTab}>
              <AnalyticsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="campaigns" current={currentTab}>
              <CampaignsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="buyers" current={currentTab}>
              <BuyersView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="leads" current={currentTab}>
              <LeadsView title="Leads" onSelectLead={openRoutingLead} onNewLeadClick={() => goToTab("submit-lead")} />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="leads" current={currentTab}>
              <LeadsView title="Leads" onSelectLead={openRoutingLead} onNewLeadClick={() => goToTab("submit-lead")} />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="bids" current={currentTab}>
              <TransactionsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="providers" current={currentTab}>
              <ProvidersView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="rejections" current={currentTab}>
              <RejectionsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="reports" current={currentTab}>
              <ReportsView onOpenLead={openRoutingLead} />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="crm" current={currentTab}>
              <CrmListView title="CRM" onNewSubmissionClick={() => goToTab("submit-crm")} />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="sales-stats" current={currentTab}>
              <SalesStatsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="no-pickups" current={currentTab}>
              <NoPickupListView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="crm-analytics" current={currentTab}>
              <CrmAnalyticsView />
            </TabPane>
          )}
          {isAdmin && (
            <TabPane tab="settings" current={currentTab}>
              <UsersView />
            </TabPane>
          )}

          {isManager && (
            <TabPane tab="sales" current={currentTab}>
              <CrmListView title="Sales" />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="fronters" current={currentTab === "sales-stats" ? "fronters" : currentTab}>
              <SalesStatsView section="agents" />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="closer-stats" current={currentTab}>
              <SalesStatsView section="closers" />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="performance" current={currentTab}>
              <PerformanceCharts
                showFilters
                title="Campaign performance"
                subtitle="Filter by campaign, closer, or DID. Each chart is daily, weekly, or monthly sales."
              />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="campaigns" current={currentTab}>
              <ManagerCampaignsView />
            </TabPane>
          )}
          {isManager && (
            <TabPane tab="closers" current={currentTab}>
              <ClosersView />
            </TabPane>
          )}

          {currentTab === "aca" && <AcaFormView />}
          {currentTab === "submit-lead" && (
            <SubmitLeadView
              onSuccess={(newLeadId) => {
                openRoutingLead(newLeadId, isAdmin ? "leads" : "my-leads");
              }}
            />
          )}
          <TabPane tab="my-leads" current={currentTab}>
            <LeadsView
              title="My Leads"
              onSelectLead={openRoutingLead}
              onNewLeadClick={() => goToTab("submit-lead")}
            />
          </TabPane>
          {currentTab === "submit-crm" && (
            <CrmFormView
              onSuccess={() => {
                goToTab(isAdmin ? "crm" : isManager ? "sales" : "my-sales");
              }}
            />
          )}
          <TabPane tab="my-crm" current={currentTab}>
            <CrmListView title="My CRM Submissions" onNewSubmissionClick={() => goToTab("submit-crm")} />
          </TabPane>
          {!isAdmin && !isManager && (
            <TabPane tab="my-sales" current={currentTab}>
              <CloserReportView />
            </TabPane>
          )}
          {!isAdmin && !isManager && currentTab === "submit-no-pickup" && <NoPickupFormView />}
          {!isAdmin && !isManager && (
            <TabPane tab="my-performance" current={currentTab}>
              <AgentPerformanceView />
            </TabPane>
          )}
          {!isAdmin && !isManager && currentTab === "account" && <AccountView />}
        </div>
      </main>

      {/* RTB Lead Buyer Routing View matching genuine buyer auction */}
      {selectedRoutingLeadId && (
        <LeadBuyerRouting
          leadId={selectedRoutingLeadId}
          onClose={closeRoutingLead}
        />
      )}
    </div>
  );
}
