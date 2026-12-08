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
} from "lucide-react";

interface AnalyticsPayload {
  range: string;
  generatedAt: string;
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

  function exportBoardPack() {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `caterlog-executive-analysis-${range}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            System Analysis &amp; Intelligence
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time gateway observability, unit economics, escrow aging, chat-to-cash funnel, courier SLAs, and vendor health scoring.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={exportBoardPack}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export Board Pack
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-400">
          Computing live system analysis across Postgres...
        </div>
      ) : !data ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-700">
          Failed to load analytics.
        </div>
      ) : (
        <>
          {/* Automated Executive Diagnostics */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-indigo-600" />
              Automated Executive Diagnostics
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

          {/* Financial Unit Economics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Gross GMV ({range.toUpperCase()})</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {fmtNaira(data.unitEconomics.gmvNaira)}
              </div>
              {data.unitEconomics.gmvDeltaPct !== null && (
                <div
                  className={`text-[11px] font-bold mt-1 ${
                    data.unitEconomics.gmvDeltaPct >= 0
                      ? "text-emerald-600"
                      : "text-rose-600"
                  }`}
                >
                  {data.unitEconomics.gmvDeltaPct >= 0 ? "+" : ""}
                  {data.unitEconomics.gmvDeltaPct}% vs previous period
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Net Platform Revenue</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                {fmtNaira(data.unitEconomics.netPlatformRevenueNaira)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Take Rate: <strong>{data.unitEconomics.effectiveTakeRatePct}%</strong> · Payout fees{" "}
                {fmtNaira(data.unitEconomics.payoutFeesNaira)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">Direct vs. Dropship GMV</div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                {fmtNaira(data.unitEconomics.directGmvNaira)} /{" "}
                <span className="text-indigo-600">
                  {fmtNaira(data.unitEconomics.dropshipGmvNaira)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Out-of-stock SKUs: <strong>{data.unitEconomics.outOfStockProducts}</strong>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">FX Treasury &amp; RTO</div>
              <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                ₦{data.unitEconomics.configuredFxRate}/$ ({data.unitEconomics.fxBufferPercent}%)
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Avg Swept FX: {data.unitEconomics.avgSweptFx ? `₦${data.unitEconomics.avgSweptFx}` : "—"} · RTO{" "}
                <strong>{data.unitEconomics.overallRtoPct}%</strong>
              </div>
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
        </>
      )}
    </div>
  );
}
