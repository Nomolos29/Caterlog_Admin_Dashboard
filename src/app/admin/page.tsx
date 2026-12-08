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
  Lock,
  Coins,
  Truck,
  Box,
} from "lucide-react";

interface KpiResponse {
  range: string;
  timeSeries?: Array<{ date: string; gmvNaira: number; orders: number }>;
  ecosystem: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalVendors: number;
    totalDropshippers: number;
    hybridUsers: number;
    activeMarketBoostSubscribers: number;
    totalActiveSubscribers: number;
    subscribersByTier: {
      RESELLER_5: number;
      STANDARD_10: number;
      GROWTH_15: number;
      PRO_CONCIERGE_20: number;
    };
  };
  catalog: {
    totalProducts: number;
    inStockProducts: number;
    outOfStockProducts: number;
    mirroredListings: number;
    marketBoostPool: number;
  };
  financials: {
    gmvNaira: number;
    platformRevenueNaira: number;
    splitFeeRevenueNaira: number;
    subscriptionRevenueNaira: number;
    escrowHeldNaira: number;
    escrowHeldCount: number;
    treasuryNgnConvertedNaira: number;
    treasuryUsdtTotal: number;
    treasuryConversionCount: number;
    verifiedTransactionsCount: number;
    platformFeeBps: number;
  };
  orders: {
    totalCreated: number;
    pendingPayment: number;
    paidAndPacking: number;
    inTransit: number;
    deliveredCompleted: number;
    cancelledRto: number;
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
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "all", label: "All Time" },
];

export default function CommandCenterPage() {
  const [range, setRange] = useState("all");
  const [data, setData] = useState<KpiResponse | null>(null);
  const [riskFlags, setRiskFlags] = useState<
    Array<{ severity: string; type: string; title: string; detail: string; href: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  async function fetchKpis(selectedRange: string) {
    setLoading(true);
    try {
      const [kpiRes, riskRes] = await Promise.all([
        fetch(`/api/admin/kpis?range=${selectedRange}`),
        fetch("/api/admin/risk"),
      ]);
      if (kpiRes.ok) {
        setData(await kpiRes.json());
      }
      if (riskRes.ok) {
        const riskJson = await riskRes.json();
        setRiskFlags(riskJson.flags ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchKpis(range);
  }, [range]);

  const totalOrders = data?.orders.totalCreated ?? 0;
  const pct = (n: number) => (totalOrders ? Math.round((n / totalOrders) * 100) : 0);

  const totalProducts = data?.catalog.totalProducts ?? 0;
  const inStockPct = totalProducts
    ? Math.round(((data?.catalog.inStockProducts ?? 0) / totalProducts) * 100)
    : 0;

  return (
    <div className="space-y-8">
      {/* Header & Date Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            360° Command Center
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live pulse across Caterlog merchants, dropshippers, escrow, USDT treasury, and order pipeline.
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

      {/* Money & Treasury Hero Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HeroMetricCard
          title="Total Transaction Volume (GMV)"
          value={data ? formatNaira(data.financials.gmvNaira) : "—"}
          subtitle={`${data?.financials.verifiedTransactionsCount ?? 0} verified payments`}
          icon={Banknote}
          accent="emerald"
        />
        <HeroMetricCard
          title="Caterlog Platform Revenue"
          value={data ? formatNaira(data.financials.platformRevenueNaira) : "—"}
          subtitle={`Splits (${(data?.financials.platformFeeBps ?? 150) / 100}%) + Subscriptions`}
          icon={TrendingUp}
          accent="indigo"
        />
        <HeroMetricCard
          title="Funds Held in Escrow"
          value={data ? formatNaira(data.financials.escrowHeldNaira) : "—"}
          subtitle={`${data?.financials.escrowHeldCount ?? 0} orders awaiting scan/review`}
          icon={Lock}
          accent="amber"
        />
        <HeroMetricCard
          title="USDT Treasury Converted"
          value={
            data
              ? `$${data.financials.treasuryUsdtTotal.toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })} USDT`
              : "—"
          }
          subtitle={`${data ? formatNaira(data.financials.treasuryNgnConvertedNaira) : "—"} swept (${data?.financials.treasuryConversionCount ?? 0} logs)`}
          icon={Coins}
          accent="sky"
        />
      </section>

      {/* Live Order Pipeline + Catalog & Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Live Order Pipeline
              </h2>
              <p className="text-xs text-slate-500">
                End-to-end fulfillment state across WhatsApp, Instagram, Telegram, TikTok &amp; Storefront
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-600"
            >
              Orders &amp; Escrow <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div
              style={{ width: `${pct(data?.orders.deliveredCompleted ?? 0)}%` }}
              className="bg-emerald-500 transition-all"
            />
            <div
              style={{ width: `${pct(data?.orders.inTransit ?? 0)}%` }}
              className="bg-indigo-500 transition-all"
            />
            <div
              style={{ width: `${pct(data?.orders.paidAndPacking ?? 0)}%` }}
              className="bg-sky-500 transition-all"
            />
            <div
              style={{ width: `${pct(data?.orders.pendingPayment ?? 0)}%` }}
              className="bg-amber-400 transition-all"
            />
            <div
              style={{ width: `${pct(data?.orders.cancelledRto ?? 0)}%` }}
              className="bg-rose-400 transition-all"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <OrderStatTile
              label="Total Created"
              value={data?.orders.totalCreated ?? 0}
              icon={ShoppingCart}
              dot="bg-slate-900"
            />
            <OrderStatTile
              label="Pending Payment"
              value={data?.orders.pendingPayment ?? 0}
              icon={Clock}
              dot="bg-amber-400"
            />
            <OrderStatTile
              label="Paid & Packing"
              value={data?.orders.paidAndPacking ?? 0}
              icon={Box}
              dot="bg-sky-500"
            />
            <OrderStatTile
              label="In Transit"
              value={data?.orders.inTransit ?? 0}
              icon={Truck}
              dot="bg-indigo-500"
            />
            <OrderStatTile
              label="Delivered / Completed"
              value={data?.orders.deliveredCompleted ?? 0}
              icon={CheckCircle2}
              dot="bg-emerald-500"
            />
            <OrderStatTile
              label="Cancelled / RTO"
              value={data?.orders.cancelledRto ?? 0}
              icon={XCircle}
              dot="bg-rose-400"
            />
          </div>
        </div>

        {/* Catalog & Products */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Catalog &amp; Products
                </h2>
                <p className="text-xs text-slate-500">
                  Master SKUs, mirrored listings &amp; Market Boost pool
                </p>
              </div>
              <Link
                href="/admin/catalog"
                className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 hover:bg-indigo-100 transition"
                title="Open Catalog"
              >
                <Package className="h-4 w-4" />
              </Link>
            </div>

            <div className="mb-4">
              <div className="flex items-baseline justify-between text-xs mb-1.5">
                <span className="text-slate-500 font-medium">In-Stock Ratio</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {inStockPct}%
                </span>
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
              <span className="text-slate-500">Total Master Products</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {data?.catalog.totalProducts ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Mirrored Dropship Listings</span>
              <span className="font-semibold text-indigo-600 tabular-nums">
                {data?.catalog.mirroredListings ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Market Boost Wholesale Pool</span>
              <span className="font-semibold text-amber-600 tabular-nums">
                {data?.catalog.marketBoostPool ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* People on the Platform + Paid Subscribers by Tier */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              People on the Platform &amp; Paid Subscriptions
            </h2>
            <p className="text-xs text-slate-500">
              Registered merchants, dropshippers, hybrid users, and active monthly USDT subscribers
            </p>
          </div>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition"
          >
            User Directory <ArrowUpRight className="h-3.5 w-3.5" />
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
            sub="Merchants selling own stock"
            icon={Store}
          />
          <EcoStat
            label="Total Dropshippers"
            value={data?.ecosystem.totalDropshippers ?? 0}
            sub="Resellers selling mirrored stock"
            icon={Users}
          />
          <EcoStat
            label="Hybrid Users"
            value={data?.ecosystem.hybridUsers ?? 0}
            sub={`${data?.ecosystem.totalActiveSubscribers ?? 0} total paid subscribers`}
            icon={Sparkles}
          />
        </div>

        {/* Paid Tiers Breakdown */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Paid Subscribers by Tier
            </span>
            <Link
              href="/admin/treasury"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-600 inline-flex items-center gap-1"
            >
              Subscriptions &amp; Treasury <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <TierTile
              price="$5 USDT/mo"
              name="Reseller / Dropshipper"
              count={data?.ecosystem.subscribersByTier.RESELLER_5 ?? 0}
            />
            <TierTile
              price="$10 USDT/mo"
              name="Standard Vendor"
              count={data?.ecosystem.subscribersByTier.STANDARD_10 ?? 0}
            />
            <TierTile
              price="$15 USDT/mo"
              name="Growth Vendor (Pickups)"
              count={data?.ecosystem.subscribersByTier.GROWTH_15 ?? 0}
            />
            <TierTile
              price="$20 USDT/mo"
              name="Pro Concierge Vendor"
              count={data?.ecosystem.subscribersByTier.PRO_CONCIERGE_20 ?? 0}
            />
          </div>
        </div>
      </section>

      {/* 14-Day GMV Velocity Chart + Automated Risk & Fraud Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                14-Day GMV &amp; Order Velocity
              </h2>
              <p className="text-xs text-slate-500">
                Daily paid transaction volume across all Caterlog channels
              </p>
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
              Live Telemetry
            </span>
          </div>
          {(() => {
            const series = data?.timeSeries ?? [];
            const maxGmv = Math.max(1, ...series.map((s) => s.gmvNaira));
            return (
              <div className="h-44 flex items-end gap-2 pt-4">
                {series.map((pt) => {
                  const hPct = Math.max(6, Math.round((pt.gmvNaira / maxGmv) * 100));
                  return (
                    <div
                      key={pt.date}
                      className="flex-1 flex flex-col items-center gap-1.5 group"
                      title={`${pt.date}: ${formatNaira(pt.gmvNaira)} (${pt.orders} orders)`}
                    >
                      <div className="text-[10px] font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition tabular-nums">
                        {pt.orders}
                      </div>
                      <div className="w-full h-32 flex items-end">
                        <div
                          style={{ height: `${hPct}%` }}
                          className="w-full rounded-t-lg bg-gradient-to-t from-emerald-600 to-teal-400 group-hover:from-indigo-600 group-hover:to-sky-400 transition-all"
                        />
                      </div>
                      <div className="text-[9px] text-slate-400 font-medium">
                        {pt.date.slice(5)}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Risk &amp; Fraud Radar
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                riskFlags.length > 0
                  ? "bg-rose-100 text-rose-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {riskFlags.length} Active
            </span>
          </div>
          {riskFlags.length === 0 ? (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 text-xs text-emerald-800">
              All clear — no high-RTO vendors, dispute clusters, or webhook failures detected.
            </div>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {riskFlags.map((flag, idx) => (
                <Link
                  key={idx}
                  href={flag.href}
                  className={`block rounded-xl border p-3 transition hover:shadow-xs ${
                    flag.severity === "HIGH"
                      ? "bg-rose-50/70 border-rose-200 text-rose-900"
                      : "bg-amber-50/70 border-amber-200 text-amber-900"
                  }`}
                >
                  <div className="text-xs font-bold">{flag.title}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{flag.detail}</div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function HeroMetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: "emerald" | "indigo" | "sky" | "amber";
}) {
  const styles = {
    emerald: "bg-emerald-50 text-emerald-600 border-emerald-100",
    indigo: "bg-indigo-50 text-indigo-600 border-indigo-100",
    sky: "bg-sky-50 text-sky-600 border-sky-100",
    amber: "bg-amber-50 text-amber-600 border-amber-100",
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs hover:shadow-md hover:border-slate-300/80 transition">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        <div
          className={`h-8 w-8 rounded-xl border flex items-center justify-center ${styles[accent]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
        {value}
      </div>
      <div className="text-[11px] text-slate-500 mt-1">{subtitle}</div>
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

function TierTile({
  price,
  name,
  count,
}: {
  price: string;
  name: string;
  count: number;
}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 flex items-center justify-between">
      <div>
        <div className="text-xs font-bold text-emerald-700">{price}</div>
        <div className="text-xs text-slate-600 mt-0.5">{name}</div>
      </div>
      <div className="text-xl font-bold text-slate-900 tabular-nums">{count}</div>
    </div>
  );
}
