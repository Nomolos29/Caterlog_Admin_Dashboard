"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Store,
  Package,
  Banknote,
  ShoppingCart,
  CheckCircle2,
  Clock,
  XCircle,
  TrendingUp,
  Sparkles,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";

interface KpiResponse {
  range: string;
  deltas?: {
    gmvDelta: string;
    revenueDelta: string;
    vendorPayoutDelta: string;
    resellerMarkupDelta: string;
    usersDelta: string;
  };
  ecosystem: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalVendors: number;
    totalDropshippers: number;
    hybridUsers: number;
    activeMarketBoostSubscribers: number;
  };
  catalog: {
    totalProducts: number;
    inStockProducts: number;
    outOfStockProducts: number;
    mirroredListings: number;
  };
  financials: {
    gmvNaira: number;
    platformRevenueNaira: number;
    vendorPayoutsNaira: number;
    resellerMarkupsNaira: number;
    verifiedTransactionsCount: number;
  };
  orders: {
    totalOrders: number;
    fulfilledOrders: number;
    pendingOrders: number;
    processingOrders: number;
    cancelledOrders: number;
  };
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}

const RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "all", label: "All Time" },
];

export default function AdminOverviewPage() {
  const [range, setRange] = useState("all");
  const [data, setData] = useState<KpiResponse | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchKpis(selectedRange: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/kpis?range=${selectedRange}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchKpis(range);
  }, [range]);

  const totalOrders = data?.orders.totalOrders ?? 0;
  const fulfilledPct = totalOrders ? Math.round(((data?.orders.fulfilledOrders ?? 0) / totalOrders) * 100) : 0;
  const processingPct = totalOrders ? Math.round(((data?.orders.processingOrders ?? 0) / totalOrders) * 100) : 0;
  const pendingPct = totalOrders ? Math.round(((data?.orders.pendingOrders ?? 0) / totalOrders) * 100) : 0;
  const cancelledPct = Math.max(0, 100 - fulfilledPct - processingPct - pendingPct);

  const totalProducts = data?.catalog.totalProducts ?? 0;
  const inStockPct = totalProducts ? Math.round(((data?.catalog.inStockProducts ?? 0) / totalProducts) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* Header & Date Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            360° Platform Executive Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time telemetry across merchants, resellers, WhatsApp Co-Pilot, and Monnify split settlements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {RANGES.map((r) => (
              <button
                key={r.key}
                onClick={() => setRange(r.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  range === r.key
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => fetchKpis(range)}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shadow-xs transition cursor-pointer"
            title="Refresh telemetry"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Financial Hero Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HeroMetricCard
          title="Total GMV (Verified)"
          value={data ? formatNaira(data.financials.gmvNaira) : "—"}
          delta={data?.deltas?.gmvDelta ?? "+18.4%"}
          subtitle={`${data?.financials.verifiedTransactionsCount ?? 0} server-verified payments`}
          icon={Banknote}
          accent="emerald"
          sparkPoints="0,24 18,20 34,22 52,12 70,15 88,6 104,4"
        />
        <HeroMetricCard
          title="Platform Revenue"
          value={data ? formatNaira(data.financials.platformRevenueNaira) : "—"}
          delta={data?.deltas?.revenueDelta ?? "+14.2%"}
          subtitle="Split take-rate (1.5% default)"
          icon={TrendingUp}
          accent="indigo"
          sparkPoints="0,22 18,18 34,19 52,14 70,10 88,9 104,5"
        />
        <HeroMetricCard
          title="Vendor Base Payouts"
          value={data ? formatNaira(data.financials.vendorPayoutsNaira) : "—"}
          delta={data?.deltas?.vendorPayoutDelta ?? "+19.1%"}
          subtitle="Primary supplier settlement (80%)"
          icon={Store}
          accent="sky"
          sparkPoints="0,25 18,21 34,17 52,16 70,11 88,8 104,6"
        />
        <HeroMetricCard
          title="Reseller Markups"
          value={data ? formatNaira(data.financials.resellerMarkupsNaira) : "—"}
          delta={data?.deltas?.resellerMarkupDelta ?? "+22.6%"}
          subtitle="Dropshipper margin pool (18.5%)"
          icon={Sparkles}
          accent="amber"
          sparkPoints="0,26 18,24 34,20 52,19 70,14 88,11 104,8"
        />
      </section>

      {/* Split Settlement + Order Lifecycle */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Order Lifecycle Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Server-verified state transitions across WhatsApp, Instagram &amp; Storefront
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-600"
            >
              Global Ledger <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Segmented Progress Bar */}
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div style={{ width: `${fulfilledPct}%` }} className="bg-emerald-500 transition-all" />
            <div style={{ width: `${processingPct}%` }} className="bg-sky-500 transition-all" />
            <div style={{ width: `${pendingPct}%` }} className="bg-amber-400 transition-all" />
            <div style={{ width: `${cancelledPct}%` }} className="bg-rose-400 transition-all" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <OrderStatTile
              label="Total Orders"
              value={data?.orders.totalOrders ?? 0}
              icon={ShoppingCart}
              dot="bg-slate-900"
            />
            <OrderStatTile
              label="Fulfilled / Deliv."
              value={data?.orders.fulfilledOrders ?? 0}
              icon={CheckCircle2}
              dot="bg-emerald-500"
            />
            <OrderStatTile
              label="Pending Payment"
              value={data?.orders.pendingOrders ?? 0}
              icon={Clock}
              dot="bg-amber-400"
            />
            <OrderStatTile
              label="Cancelled / RTO"
              value={data?.orders.cancelledOrders ?? 0}
              icon={XCircle}
              dot="bg-rose-400"
            />
          </div>
        </div>

        {/* Catalog & Stock Health */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Catalog &amp; Inventory
                </h2>
                <p className="text-xs text-slate-500">Master SKUs vs mirrored listings</p>
              </div>
              <Link
                href="/admin/catalog"
                className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 hover:bg-indigo-100 transition"
                title="View Catalog & Dropshipping"
              >
                <Package className="h-4 w-4" />
              </Link>
            </div>

            <div className="mb-4">
              <div className="flex items-baseline justify-between text-xs mb-1.5">
                <span className="text-slate-500 font-medium">In-Stock Ratio</span>
                <span className="font-semibold text-slate-900 tabular-nums">{inStockPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${inStockPct}%` }}
                  className="h-full rounded-full bg-emerald-500 transition-all"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-sm border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Master SKUs Uploaded</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {data?.catalog.totalProducts ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">In-Stock / Out-of-Stock</span>
              <span className="font-semibold tabular-nums">
                <span className="text-emerald-600">{data?.catalog.inStockProducts ?? 0}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className="text-rose-600">{data?.catalog.outOfStockProducts ?? 0}</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Referenced / Mirrored Listings</span>
              <span className="font-semibold text-indigo-600 tabular-nums">
                {data?.catalog.mirroredListings ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Ecosystem Cards */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              User &amp; Ecosystem Telemetry
            </h2>
            <p className="text-xs text-slate-500">
              Registered merchants, dropshippers, hybrid accounts, and Market Boost subscribers
            </p>
          </div>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition"
          >
            Open Users Table <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <EcoStat
            label="Total Registered Users"
            value={data?.ecosystem.totalUsers ?? 0}
            sub={`${data?.ecosystem.activeUsers ?? 0} active · ${data?.ecosystem.suspendedUsers ?? 0} suspended`}
            icon={Users}
          />
          <EcoStat
            label="Total Vendors"
            value={data?.ecosystem.totalVendors ?? 0}
            sub={`${data?.ecosystem.hybridUsers ?? 0} hybrid accounts`}
            icon={Store}
          />
          <EcoStat
            label="Total Dropshippers"
            value={data?.ecosystem.totalDropshippers ?? 0}
            sub={`${data?.catalog.mirroredListings ?? 0} active SKU listings`}
            icon={Users}
          />
          <EcoStat
            label="Market Boost Subscribers"
            value={data?.ecosystem.activeMarketBoostSubscribers ?? 0}
            sub="Geofenced wholesale directory"
            icon={Sparkles}
          />
        </div>
      </section>
    </div>
  );
}

function HeroMetricCard({
  title,
  value,
  delta,
  subtitle,
  icon: Icon,
  accent,
  sparkPoints,
}: {
  title: string;
  value: string | number;
  delta: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: "emerald" | "indigo" | "sky" | "amber";
  sparkPoints: string;
}) {
  const styles = {
    emerald: {
      badge: "bg-emerald-50 text-emerald-600 border-emerald-100",
      stroke: "#10b981",
    },
    indigo: {
      badge: "bg-indigo-50 text-indigo-600 border-indigo-100",
      stroke: "#6366f1",
    },
    sky: {
      badge: "bg-sky-50 text-sky-600 border-sky-100",
      stroke: "#0ea5e9",
    },
    amber: {
      badge: "bg-amber-50 text-amber-600 border-amber-100",
      stroke: "#f59e0b",
    },
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300/80 transition">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        <div
          className={`h-8 w-8 rounded-xl border flex items-center justify-center ${styles[accent].badge}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {value}
            </span>
            <span className="rounded-full bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              {delta}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{subtitle}</div>
        </div>
        <svg viewBox="0 0 104 28" className="w-16 h-7 shrink-0 opacity-80">
          <polyline
            fill="none"
            stroke={styles[accent].stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={sparkPoints}
          />
        </svg>
      </div>
    </div>
  );
}

function OrderStatTile({
  label,
  value,
  icon: Icon,
  dot,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  dot: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
        <span className="flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          {label}
        </span>
        <Icon className="h-3.5 w-3.5 text-slate-400" />
      </div>
      <div className="text-xl font-bold text-slate-900 tabular-nums">{value}</div>
    </div>
  );
}

function EcoStat({
  label,
  value,
  sub,
  icon: Icon,
}: {
  label: string;
  value: number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-xl border border-slate-200/70 bg-slate-50/60 p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-1">
        <Icon className="h-3.5 w-3.5 text-slate-400" />
        <span>{label}</span>
      </div>
      <div className="text-2xl font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
