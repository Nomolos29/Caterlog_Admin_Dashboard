"use client";

import { FormEvent, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Coins, Plus, RefreshCw, X, ArrowUpRight, Wallet } from "lucide-react";

interface TreasuryPayload {
  summary: {
    activeSubscribers: number;
    expiringSubscribers: number;
    overdueSubscribers: number;
    totalSubscriptionNgn: number;
    totalSweptNgn: number;
    totalUsdtConverted: number;
    conversionCount: number;
  };
  subscribers: Array<{
    id: string;
    fullName: string;
    businessName: string | null;
    email: string;
    role: string;
    subscriptionTier: string | null;
    subscriptionStatus: string;
    paidNgnNaira: number;
    subscriptionFxRate: number | null;
    subscriptionRenewsAt: string | null;
  }>;
  conversions: Array<{
    id: string;
    provider: string;
    ngnAmountNaira: number;
    usdtAmount: number;
    fxRate: number;
    network: string;
    txHash: string | null;
    status: string;
    createdAt: string;
  }>;
}

const TIER_LABELS: Record<string, string> = {
  RESELLER_5: "$5 USDT/mo — Reseller",
  STANDARD_10: "$10 USDT/mo — Standard Vendor",
  GROWTH_15: "$15 USDT/mo — Growth Vendor",
  PRO_CONCIERGE_20: "$20 USDT/mo — Pro Concierge",
};

export default function SubscriptionsTreasuryPage() {
  const [data, setData] = useState<TreasuryPayload | null>(null);
  const [tierFilter, setTierFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [showLogModal, setShowLogModal] = useState(false);

  const [provider, setProvider] = useState("YELLOW_CARD");
  const [network, setNetwork] = useState("TRC20");
  const [ngnAmount, setNgnAmount] = useState("500000");
  const [fxRate, setFxRate] = useState("1620");
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadTreasury = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tierFilter) params.set("tier", tierFilter);
      const res = await fetch(`/api/admin/treasury?${params.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [tierFilter]);

  useEffect(() => {
    loadTreasury();
  }, [loadTreasury]);

  async function handleLogConversion(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/admin/treasury", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        network,
        ngnAmountNaira: Number(ngnAmount),
        fxRate: Number(fxRate),
        txHash,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error ?? "Failed to record conversion");
      return;
    }
    setShowLogModal(false);
    setTxHash("");
    loadTreasury();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Subscriptions &amp; USDT Treasury Monitor
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track $5 / $10 / $15 / $20 SaaS subscriptions and NGN-to-USDT corporate wallet sweeps (Yellow Card, Quidax, Daya).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadTreasury}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => setShowLogModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log USDT Sweep
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatBox
          label="Active Paid Subscribers"
          value={data?.summary.activeSubscribers ?? 0}
          sub={`${data?.summary.expiringSubscribers ?? 0} expiring · ${data?.summary.overdueSubscribers ?? 0} overdue`}
        />
        <StatBox
          label="Subscription NGN Collected"
          value={`₦${(data?.summary.totalSubscriptionNgn ?? 0).toLocaleString()}`}
          sub="Across $5 – $20 monthly tiers"
        />
        <StatBox
          label="Total NGN Swept to Crypto"
          value={`₦${(data?.summary.totalSweptNgn ?? 0).toLocaleString()}`}
          sub={`${data?.summary.conversionCount ?? 0} settlement sweeps`}
        />
        <StatBox
          label="Corporate USDT Reserve"
          value={`$${(data?.summary.totalUsdtConverted ?? 0).toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })} USDT`}
          sub="BEP20 · Polygon · TRC20"
        />
      </div>

      {/* Subscription Ledger */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Subscription Ledger
            </h2>
          </div>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value="">All Tiers</option>
            <option value="RESELLER_5">$5 Reseller</option>
            <option value="STANDARD_10">$10 Standard Vendor</option>
            <option value="GROWTH_15">$15 Growth Vendor</option>
            <option value="PRO_CONCIERGE_20">$20 Pro Concierge</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3">Subscriber</th>
                <th className="px-5 py-3">Tier</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">NGN Paid &amp; Locked FX</th>
                <th className="px-5 py-3">Next Renewal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.subscribers ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    No active or overdue paid subscribers recorded yet.
                  </td>
                </tr>
              ) : (
                data!.subscribers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/admin/users/${s.id}`}
                        className="font-semibold text-slate-900 hover:text-emerald-700 inline-flex items-center gap-1"
                      >
                        {s.businessName || s.fullName}
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                      <div className="text-[11px] text-slate-500">{s.email}</div>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-800">
                      {s.subscriptionTier
                        ? TIER_LABELS[s.subscriptionTier] ?? s.subscriptionTier
                        : "—"}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          s.subscriptionStatus === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : s.subscriptionStatus === "OVERDUE"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {s.subscriptionStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 tabular-nums">
                      <div className="font-semibold text-slate-900">
                        ₦{s.paidNgnNaira.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        FX: {s.subscriptionFxRate ? `₦${s.subscriptionFxRate}/$` : "—"}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {s.subscriptionRenewsAt
                        ? new Date(s.subscriptionRenewsAt).toLocaleDateString()
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fiat-to-USDT Conversion Log */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center gap-2">
          <Wallet className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Fiat-to-USDT Treasury Conversion Log
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Ramp Provider</th>
                <th className="px-5 py-3">NGN Swept</th>
                <th className="px-5 py-3">USDT Credited</th>
                <th className="px-5 py-3">FX Rate</th>
                <th className="px-5 py-3">Network &amp; Tx Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.conversions ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    No USDT conversions logged yet. Click &ldquo;Log USDT Sweep&rdquo; to record a Yellow Card / Quidax / Daya conversion.
                  </td>
                </tr>
              ) : (
                data!.conversions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap">
                      {new Date(c.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {c.provider}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-700">
                      ₦{c.ngnAmountNaira.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums font-bold text-emerald-700">
                      ${c.usdtAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-600">
                      ₦{c.fxRate.toLocaleString()}/$
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500">
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 font-semibold mr-2">
                        {c.network}
                      </span>
                      {c.txHash ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Log Conversion Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Log Fiat-to-USDT Sweep
              </h3>
              <button
                onClick={() => setShowLogModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            <form onSubmit={handleLogConversion} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">
                    On-Ramp Provider
                  </label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                  >
                    <option value="YELLOW_CARD">Yellow Card</option>
                    <option value="QUIDAX">Quidax</option>
                    <option value="DAYA">Daya</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">
                    USDT Network
                  </label>
                  <select
                    value={network}
                    onChange={(e) => setNetwork(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                  >
                    <option value="TRC20">TRC20</option>
                    <option value="BEP20">BEP20</option>
                    <option value="POLYGON">Polygon</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">
                    NGN Swept (₦)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={ngnAmount}
                    onChange={(e) => setNgnAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">
                    FX Rate (₦ / USDT)
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min={1}
                    value={fxRate}
                    onChange={(e) => setFxRate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Transaction Hash / Reference (Optional)
                </label>
                <input
                  type="text"
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="0x... or TRON tx hash"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 font-semibold text-white cursor-pointer"
                >
                  Record Conversion
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatBox({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">{value}</div>
      <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>
    </div>
  );
}
