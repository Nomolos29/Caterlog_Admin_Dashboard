"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  BarChart3,
  RefreshCw,
  Download,
  Activity,
  TrendingUp,
  ShieldAlert,
  Truck,
  Award,
  CheckCircle2,
  AlertTriangle,
  Database,
  Printer,
  Building2,
  Globe2,
  ShieldCheck,
  Sparkles,
  FileSpreadsheet,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface AnalyticsPayload {
  range: string;
  generatedAt: string;
  executiveOverview: {
    annualizedGmvNaira: number;
    annualizedRevenueNaira: number;
    estimatedMrrUsd: number;
    estimatedMrrNaira: number;
    estimatedArrUsd: number;
    activeMerchantsCount: number;
    totalRegisteredStores: number;
    avgGmvPerActiveMerchantNaira: number;
    arpmNaira: number;
    totalBuyers: number;
    repeatBuyers: number;
    repeatBuyerRatePct: number;
    top5ConcentrationPct: number;
    top10ConcentrationPct: number;
    monthlyGrowth: Array<{
      month: string;
      gmvNaira: number;
      orders: number;
      newUsers: number;
    }>;
    geographicFootprint: Array<{
      state: string;
      vendors: number;
      orders: number;
      gmvNaira: number;
    }>;
    networkEffects: {
      activeMasterSkus: number;
      mirroredResellerListings: number;
      catalogMultiplier: number;
      publishedMarketBoostStores: number;
      totalChatMessagesProcessed: number;
      botAutomationPct: number;
    };
    bankCompliance: {
      kycStoreCoveragePct: number;
      kycGmvCoveragePct: number;
      refundedNaira: number;
      refundRatePct: number;
      payoutSuccessPct: number;
      escrowLiabilityNaira: number;
      staff2faCompliancePct: number;
      totalAuditedAdminActions: number;
      blacklistedThreatsBlocked: number;
      makerCheckerThresholdNaira: number;
    };
  };
  systemHealth: {
    dbLatencyMs: number;
    webhookSuccessPct: number;
    webhooksTotal: number;
    webhooksFailed: number;
    gateways: {
      monnify: boolean;
      metaWhatsapp: boolean;
      shipbubble: boolean;
      dojahKyc: boolean;
      resendMailer: boolean;
    };
    storage: {
      chatMessages: number;
      webhookLogs: number;
      commerceEvents: number;
      vendorSessions: number;
      mediaAssets: number;
    };
  };
  unitEconomics: {
    gmvNaira: number;
    gmvDeltaPct: number | null;
    splitRevenueNaira: number;
    subRevenueNaira: number;
    payoutFeesNaira: number;
    grossPlatformRevenueNaira: number;
    netPlatformRevenueNaira: number;
    effectiveTakeRatePct: number;
    directGmvNaira: number;
    dropshipGmvNaira: number;
    configuredFxRate: number;
    fxBufferPercent: number;
    avgSweptFx: number | null;
    outOfStockProducts: number;
    overallRtoPct: number;
  };
  escrowAging: {
    bucket0to3dNaira: number;
    bucket4to7dNaira: number;
    bucket8to14dNaira: number;
    bucketOver14dNaira: number;
    totalHeldNaira: number;
  };
  funnel: Array<{ step: string; count: number }>;
  channels: Array<{
    channel: string;
    orders: number;
    paidOrders: number;
    gmvNaira: number;
    aovNaira: number;
    conversionPct: number;
  }>;
  courierScorecard: Array<{
    provider: string;
    shipments: number;
    deliveredPct: number;
    rtoPct: number;
    avgTransitHours: number | null;
  }>;
  vendorScores: Array<{
    vendorId: string;
    businessName: string;
    state: string;
    trustLevel: number;
    kycStatus: string;
    orders: number;
    gmvNaira: number;
    rtoPct: number;
    disputes: number;
    score: number;
    recommendation: string;
  }>;
  insights: Array<{ severity: "INFO" | "WARN" | "CRITICAL"; text: string }>;
}

const fmtNaira = (n: number) => `₦${Math.round(n).toLocaleString()}`;

export default function SystemAnalyticsPage() {
  const [range, setRange] = useState("30d");
  const [tab, setTab] = useState<"EXECUTIVE" | "OPERATIONS">("EXECUTIVE");
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?range=${range}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  function exportJsonBoardPack() {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `caterlog-investor-data-room-${range}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportExecutiveCsv() {
    if (!data) return;
    const ex = data.executiveOverview;
    downloadCsv(
      `caterlog-executive-summary-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Metric", "Value"],
      [
        ["Reporting Window", range.toUpperCase()],
        ["Generated At", data.generatedAt],
        ["Period GMV (NGN)", data.unitEconomics.gmvNaira],
        ["Annualized GMV Run-Rate (NGN)", ex.annualizedGmvNaira],
        ["Annualized Platform Revenue Run-Rate (NGN)", ex.annualizedRevenueNaira],
        ["Estimated SaaS MRR (USD)", ex.estimatedMrrUsd],
        ["Estimated SaaS ARR (USD)", ex.estimatedArrUsd],
        ["Effective Take Rate (%)", data.unitEconomics.effectiveTakeRatePct],
        ["Total Registered Stores", ex.totalRegisteredStores],
        ["Active Transacting Stores", ex.activeMerchantsCount],
        ["Total Buyers", ex.totalBuyers],
        ["Repeat Buyer Rate (%)", ex.repeatBuyerRatePct],
        ["Top-5 Merchant Concentration (% GMV)", ex.top5ConcentrationPct],
        ["Top-10 Merchant Concentration (% GMV)", ex.top10ConcentrationPct],
        ["KYC Coverage (% of GMV)", ex.bankCompliance.kycGmvCoveragePct],
        ["Refund Rate (% of GMV)", ex.bankCompliance.refundRatePct],
        ["Payout Success Rate (%)", ex.bankCompliance.payoutSuccessPct],
        ["Staff 2FA Compliance (%)", ex.bankCompliance.staff2faCompliancePct],
        ["Catalog Dropship Multiplier", `${ex.networkEffects.catalogMultiplier}x`],
        ["WhatsApp Full-Auto Bot Adoption (%)", ex.networkEffects.botAutomationPct],
      ]
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            System Analysis &amp; Institutional Data Room
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Macro investor metrics, bank/CBN compliance due diligence, 6-month growth cohorts, and live platform operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {[
              { k: "7d", l: "7D" },
              { k: "30d", l: "30D" },
              { k: "90d", l: "90D" },
              { k: "all", l: "All" },
            ].map((r) => (
              <button
                key={r.k}
                onClick={() => setRange(r.k)}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition cursor-pointer ${
                  range === r.k
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {r.l}
              </button>
            ))}
          </div>
          <button
            onClick={load}
            title="Refresh Live Data"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={exportExecutiveCsv}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            onClick={exportJsonBoardPack}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Data Room JSON
          </button>
          <button
            onClick={() => window.print()}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs print:hidden">
        <button
          onClick={() => setTab("EXECUTIVE")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            tab === "EXECUTIVE"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Executive, Investor &amp; Bank Pitch View (Entire System)
        </button>
        <button
          onClick={() => setTab("OPERATIONS")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            tab === "OPERATIONS"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Operations, Funnels &amp; Merchant Health
        </button>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-400">
          Compiling institutional system intelligence from live PostgreSQL...
        </div>
      ) : !data ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-700">
          Failed to load analytics.
        </div>
      ) : tab === "EXECUTIVE" ? (
        /* ==================== TAB 1: ENTIRE SYSTEM — INVESTOR & BANK VIEW ==================== */
        <div className="space-y-6">
          {/* Pitch Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-emerald-950 p-6 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  Caterlog Commerce Platform · Verified Live Telemetry
                </div>
                <h2 className="text-xl font-extrabold mt-1">
                  Executive Financial, Growth &amp; Compliance Brief
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Window: {range.toUpperCase()} · Snapshot:{" "}
                  {new Date(data.generatedAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-6">
                <div>
                  <div className="text-[11px] text-slate-300">Annualized GMV Run-Rate</div>
                  <div className="text-2xl font-extrabold text-emerald-300 tabular-nums">
                    {fmtNaira(data.executiveOverview.annualizedGmvNaira)}
                  </div>
                </div>
                <div className="border-l border-white/15 pl-6">
                  <div className="text-[11px] text-slate-300">Est. SaaS ARR (USDT)</div>
                  <div className="text-2xl font-extrabold text-white tabular-nums">
                    ${data.executiveOverview.estimatedArrUsd.toLocaleString()}/yr
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Core Investor KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">
                Annualized Revenue Run-Rate
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {fmtNaira(data.executiveOverview.annualizedRevenueNaira)}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                Effective Take Rate: {data.unitEconomics.effectiveTakeRatePct}%
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">
                SaaS MRR (Active Tiers)
              </div>
              <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
                ${data.executiveOverview.estimatedMrrUsd.toLocaleString()}/mo
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                ≈ {fmtNaira(data.executiveOverview.estimatedMrrNaira)}/mo @ ₦
                {data.unitEconomics.configuredFxRate}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">
                Buyer Retention &amp; ARPM
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {data.executiveOverview.repeatBuyerRatePct}% Repeat
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {data.executiveOverview.repeatBuyers.toLocaleString()} /{" "}
                {data.executiveOverview.totalBuyers.toLocaleString()} buyers · ARPM{" "}
                {fmtNaira(data.executiveOverview.arpmNaira)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">
                Concentration Risk (Top 5 / 10)
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {data.executiveOverview.top5ConcentrationPct}% /{" "}
                {data.executiveOverview.top10ConcentrationPct}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {data.executiveOverview.activeMerchantsCount} active of{" "}
                {data.executiveOverview.totalRegisteredStores} stores
              </div>
            </div>
          </div>

          {/* 6-Month MoM Platform Growth Curve */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  6-Month Platform Growth Trajectory (MoM GMV, Orders &amp; Signups)
                </h3>
                <p className="text-xs text-slate-500">
                  Verified monthly transaction volume and merchant acquisition velocity across the entire Caterlog ecosystem.
                </p>
              </div>
            </div>
            {(() => {
              const rows = data.executiveOverview.monthlyGrowth;
              const maxGmv = Math.max(1, ...rows.map((r) => r.gmvNaira));
              return (
                <div className="grid grid-cols-6 gap-3 pt-4 items-end h-56">
                  {rows.map((m) => {
                    const pct = Math.max(8, Math.round((m.gmvNaira / maxGmv) * 100));
                    return (
                      <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                        <div className="text-[10px] font-bold text-slate-700 tabular-nums">
                          {fmtNaira(m.gmvNaira)}
                        </div>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            style={{ height: `${pct}%` }}
                            className="w-full rounded-t-xl bg-gradient-to-t from-indigo-600 via-emerald-500 to-teal-400 transition-all"
                          />
                        </div>
                        <div className="text-[11px] font-bold text-slate-800">{m.month}</div>
                        <div className="text-[10px] text-slate-500 text-center">
                          {m.orders} ord · +{m.newUsers} usr
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Bank, CBN & Risk Due-Diligence Scorecard */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Bank, Payment Partner &amp; Compliance Due-Diligence Scorecard
                </h3>
                <p className="text-xs text-slate-500">
                  Institutional controls, KYC coverage, settlement reliability, and AML/fraud governance metrics.
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[10px] font-extrabold">
                AUDIT-READY
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                {
                  label: "KYC-Verified GMV %",
                  val: `${data.executiveOverview.bankCompliance.kycGmvCoveragePct}%`,
                  sub: `${data.executiveOverview.bankCompliance.kycStoreCoveragePct}% of all stores`,
                },
                {
                  label: "Payout Success Rate",
                  val: `${data.executiveOverview.bankCompliance.payoutSuccessPct}%`,
                  sub: "Monnify disbursements",
                },
                {
                  label: "Refund / Dispute Rate",
                  val: `${data.executiveOverview.bankCompliance.refundRatePct}%`,
                  sub: fmtNaira(data.executiveOverview.bankCompliance.refundedNaira),
                },
                {
                  label: "Staff 2FA Enforcement",
                  val: `${data.executiveOverview.bankCompliance.staff2faCompliancePct}%`,
                  sub: `Maker-Checker ≥ ${fmtNaira(
                    data.executiveOverview.bankCompliance.makerCheckerThresholdNaira
                  )}`,
                },
                {
                  label: "Immutable Audit & AML",
                  val: data.executiveOverview.bankCompliance.totalAuditedAdminActions.toLocaleString(),
                  sub: `${data.executiveOverview.bankCompliance.blacklistedThreatsBlocked} threats blacklisted`,
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="text-[11px] font-semibold text-slate-500">{m.label}</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
                    {m.val}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{m.sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Ecosystem Network Effects & Geographic Footprint */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-fuchsia-600" />
                Network Effects &amp; AI Automation Moat
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-fuchsia-50/60 border border-fuchsia-200 p-3.5">
                  <div className="text-fuchsia-800 font-semibold">Dropship Catalog Multiplier</div>
                  <div className="text-2xl font-extrabold text-fuchsia-950 mt-1">
                    {data.executiveOverview.networkEffects.catalogMultiplier}×
                  </div>
                  <div className="text-[11px] text-fuchsia-700 mt-0.5">
                    {data.executiveOverview.networkEffects.activeMasterSkus} master SKUs →{" "}
                    {data.executiveOverview.networkEffects.mirroredResellerListings} mirrored listings
                  </div>
                </div>
                <div className="rounded-xl bg-teal-50/60 border border-teal-200 p-3.5">
                  <div className="text-teal-800 font-semibold">WhatsApp Bot Automation</div>
                  <div className="text-2xl font-extrabold text-teal-950 mt-1">
                    {data.executiveOverview.networkEffects.botAutomationPct}%
                  </div>
                  <div className="text-[11px] text-teal-700 mt-0.5">
                    Stores in FULL_AUTO ·{" "}
                    {data.executiveOverview.networkEffects.totalChatMessagesProcessed.toLocaleString()}{" "}
                    msgs processed
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-sky-600" />
                Geographic Footprint (Top States)
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">State</th>
                    <th className="px-4 py-2.5">Stores</th>
                    <th className="px-4 py-2.5">Orders</th>
                    <th className="px-4 py-2.5 text-right">GMV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.executiveOverview.geographicFootprint.map((g) => (
                    <tr key={g.state}>
                      <td className="px-4 py-2.5 font-bold text-slate-800">{g.state}</td>
                      <td className="px-4 py-2.5 tabular-nums">{g.vendors}</td>
                      <td className="px-4 py-2.5 tabular-nums">{g.orders}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                        {fmtNaira(g.gmvNaira)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== TAB 2: OPERATIONS, FUNNELS & MERCHANT HEALTH ==================== */
        <div className="space-y-6">
          {/* Automated Executive Diagnostics */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-indigo-600" />
              Automated Operational Diagnostics
            </div>
            <div className="space-y-2">
              {data.insights.map((ins, i) => (
                <div
                  key={i}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
                    ins.severity === "CRITICAL"
                      ? "bg-rose-50 border-rose-200 text-rose-900"
                      : ins.severity === "WARN"
                      ? "bg-amber-50 border-amber-200 text-amber-900"
                      : "bg-emerald-50 border-emerald-200 text-emerald-900"
                  }`}
                >
                  {ins.severity === "INFO" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <span>{ins.text}</span>
                </div>
              ))}
            </div>
          </div>

          {/* System & Gateway Health Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-600" />
                System &amp; External Gateway Observability
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                  DB Query Latency: <strong>{data.systemHealth.dbLatencyMs}ms</strong>
                </span>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-800">
                  Webhook Success: <strong>{data.systemHealth.webhookSuccessPct}%</strong>
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { name: "Monnify Payments", ok: data.systemHealth.gateways.monnify },
                { name: "Meta WhatsApp API", ok: data.systemHealth.gateways.metaWhatsapp },
                { name: "Shipbubble Logistics", ok: data.systemHealth.gateways.shipbubble },
                { name: "Dojah KYC Engine", ok: data.systemHealth.gateways.dojahKyc },
                { name: "Resend Mailer", ok: data.systemHealth.gateways.resendMailer },
              ].map((gw) => (
                <div
                  key={gw.name}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center justify-between"
                >
                  <span className="text-xs font-semibold text-slate-800">{gw.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      gw.ok
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {gw.ok ? "LIVE" : "ENV KEY REQ"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Escrow Aging + Chat-to-Cash Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Database className="h-4 w-4 text-amber-600" />
                  Escrow Aging Waterfall
                </div>
                <span className="text-xs font-bold text-slate-700 tabular-nums">
                  Total Held: {fmtNaira(data.escrowAging.totalHeldNaira)}
                </span>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  { label: "0 – 3 Days (Normal)", val: data.escrowAging.bucket0to3dNaira, color: "bg-emerald-500" },
                  { label: "4 – 7 Days (In Transit)", val: data.escrowAging.bucket4to7dNaira, color: "bg-sky-500" },
                  { label: "8 – 14 Days (Delayed)", val: data.escrowAging.bucket8to14dNaira, color: "bg-amber-500" },
                  { label: "> 14 Days (Critical Stuck)", val: data.escrowAging.bucketOver14dNaira, color: "bg-rose-600" },
                ].map((b) => {
                  const pct =
                    data.escrowAging.totalHeldNaira > 0
                      ? Math.round((b.val / data.escrowAging.totalHeldNaira) * 100)
                      : 0;
                  return (
                    <div key={b.label} className="space-y-1">
                      <div className="flex justify-between font-semibold text-slate-700">
                        <span>{b.label}</span>
                        <span className="tabular-nums">
                          {fmtNaira(b.val)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div style={{ width: `${pct}%` }} className={`h-full ${b.color}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-600" />
                Chat-to-Cash Conversion Funnel
              </div>
              <div className="space-y-3 text-xs">
                {data.funnel.map((step, idx) => {
                  const topCount = Math.max(1, data.funnel[0]?.count ?? 1);
                  const widthPct = Math.max(4, Math.round((step.count / topCount) * 100));
                  const prevCount = idx > 0 ? data.funnel[idx - 1].count : step.count;
                  const stepConv =
                    idx === 0
                      ? 100
                      : prevCount > 0
                      ? Math.round((step.count / prevCount) * 100)
                      : 0;
                  return (
                    <div key={step.step} className="space-y-1">
                      <div className="flex justify-between font-semibold text-slate-700">
                        <span>{step.step}</span>
                        <span className="tabular-nums">
                          {step.count.toLocaleString()}{" "}
                          {idx > 0 && (
                            <span className="text-[10px] text-slate-400">({stepConv}% step)</span>
                          )}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className="h-full bg-gradient-to-r from-indigo-600 to-teal-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Channel Attribution & Courier SLA Scorecard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-slate-900">
                Sales Channel Attribution &amp; AOV
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Channel</th>
                    <th className="px-4 py-2.5">Orders</th>
                    <th className="px-4 py-2.5">Conv %</th>
                    <th className="px-4 py-2.5">AOV</th>
                    <th className="px-4 py-2.5 text-right">GMV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.channels.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No channel orders in this period.
                      </td>
                    </tr>
                  ) : (
                    data.channels.map((ch) => (
                      <tr key={ch.channel}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                          {ch.channel}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{ch.orders}</td>
                        <td className="px-4 py-2.5 font-bold text-emerald-700">
                          {ch.conversionPct}%
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{fmtNaira(ch.aovNaira)}</td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                          {fmtNaira(ch.gmvNaira)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-slate-900 flex items-center gap-2">
                <Truck className="h-4 w-4 text-violet-600" />
                Courier SLA Scorecard
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Courier</th>
                    <th className="px-4 py-2.5">Shipments</th>
                    <th className="px-4 py-2.5">Delivered %</th>
                    <th className="px-4 py-2.5">RTO %</th>
                    <th className="px-4 py-2.5 text-right">Avg Transit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.courierScorecard.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No shipments recorded in this period.
                      </td>
                    </tr>
                  ) : (
                    data.courierScorecard.map((c) => (
                      <tr key={c.provider}>
                        <td className="px-4 py-2.5 font-bold text-slate-800">{c.provider}</td>
                        <td className="px-4 py-2.5 tabular-nums">{c.shipments}</td>
                        <td className="px-4 py-2.5 font-bold text-emerald-700">
                          {c.deliveredPct}%
                        </td>
                        <td
                          className={`px-4 py-2.5 font-bold ${
                            c.rtoPct >= 15 ? "text-rose-600" : "text-slate-600"
                          }`}
                        >
                          {c.rtoPct}%
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600">
                          {c.avgTransitHours !== null ? `${c.avgTransitHours}h` : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vendor Health Scoring Leaderboard */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-600" />
                Vendor Health Score Leaderboard (0–100) &amp; Trust Recommendations
              </div>
              <span className="text-[11px] text-slate-500">Top 20 stores by volume</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Store</th>
                    <th className="px-4 py-3">Trust / KYC</th>
                    <th className="px-4 py-3">Orders / GMV</th>
                    <th className="px-4 py-3">RTO / Disputes</th>
                    <th className="px-4 py-3">Health Score</th>
                    <th className="px-4 py-3 text-right">Recommendation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.vendorScores.map((v) => (
                    <tr key={v.vendorId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${v.vendorId}`}
                          className="font-bold text-slate-900 hover:text-indigo-600"
                        >
                          {v.businessName}
                        </Link>
                        <div className="text-[11px] text-slate-400">{v.state}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-700">L{v.trustLevel}</span> ·{" "}
                        <span className="text-[11px] text-slate-500">{v.kycStatus}</span>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-bold text-slate-900">{fmtNaira(v.gmvNaira)}</div>
                        <div className="text-[11px] text-slate-400">{v.orders} orders</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {v.rtoPct}% RTO · {v.disputes} disputes
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                            v.score >= 80
                              ? "bg-emerald-100 text-emerald-800"
                              : v.score >= 55
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {v.score} / 100
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            v.recommendation === "PROMOTE_TO_L2" ||
                            v.recommendation === "PROMOTE_TO_L1"
                              ? "bg-indigo-100 text-indigo-800"
                              : v.recommendation === "AT_RISK_REVIEW"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {v.recommendation.replace(/_/g, " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
