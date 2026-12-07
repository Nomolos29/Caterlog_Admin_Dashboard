"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Search,
  FileCode2,
  RefreshCw,
  X,
  Lock,
  Unlock,
  RotateCcw,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Download,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface OrderRow {
  id: string;
  shortCode: string;
  channel: string;
  status: string;
  escrowStatus: string;
  escrowFrozenReason: string | null;
  createdAt: string;
  subtotalNaira: number;
  shippingFeeNaira: number;
  totalAmountNaira: number;
  amountPaidNaira: number;
  refundedAmountNaira: number;
  vendorSplitNaira: number;
  resellerSplitNaira: number;
  platformFeeNaira: number;
  isDropship: boolean;
  dropshipperName: string | null;
  gatewayRef: string | null;
  vendor: { id: string; businessName: string; role: string } | null;
  customer: { name: string | null; whatsappPhone: string } | null;
  webhookLog: unknown;
}

function formatNaira(n: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(n);
}

const ESCROW_BADGE: Record<string, string> = {
  NONE: "bg-slate-100 text-slate-600 border-slate-200",
  HELD: "bg-amber-50 text-amber-800 border-amber-200",
  FROZEN_DISPUTE: "bg-rose-50 text-rose-700 border-rose-300",
  RELEASED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REFUNDED_PARTIAL: "bg-indigo-50 text-indigo-700 border-indigo-200",
  REFUNDED_FULL: "bg-purple-50 text-purple-700 border-purple-200",
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [adminRole, setAdminRole] = useState("SUPER_ADMIN");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [escrowFilter, setEscrowFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [selectedWebhook, setSelectedWebhook] = useState<OrderRow | null>(null);
  const [escrowOrder, setEscrowOrder] = useState<OrderRow | null>(null);
  const [escrowAction, setEscrowAction] = useState<
    | "FORCE_PAYMENT_RECHECK"
    | "ESCROW_FREEZE"
    | "ESCROW_RELEASE"
    | "ESCROW_REFUND_FULL"
    | "ESCROW_REFUND_PARTIAL"
  >("ESCROW_FREEZE");
  const [escrowReason, setEscrowReason] = useState("");
  const [partialRefundNaira, setPartialRefundNaira] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "20");
      if (q) params.set("q", q);
      if (statusFilter) params.set("status", statusFilter);
      if (escrowFilter) params.set("escrowStatus", escrowFilter);
      if (channelFilter) params.set("channel", channelFilter);

      const res = await fetch(`/api/admin/orders?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders ?? []);
        setAdminRole(data.currentAdminRole ?? "SUPER_ADMIN");
        setTotalPages(data.pagination?.totalPages ?? 1);
        setTotalCount(data.pagination?.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, escrowFilter, channelFilter, page]);

  useEffect(() => {
    const t = setTimeout(() => loadOrders(), 200);
    return () => clearTimeout(t);
  }, [loadOrders]);

  const isSuperAdmin = adminRole === "SUPER_ADMIN";

  function openEscrowModal(order: OrderRow) {
    setEscrowOrder(order);
    setEscrowAction("ESCROW_FREEZE");
    setEscrowReason("");
    setPartialRefundNaira(Math.max(0, order.totalAmountNaira - order.shippingFeeNaira));
  }

  async function submitEscrowControl() {
    if (!escrowOrder) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${escrowOrder.id}/escrow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: escrowAction,
          reason: escrowReason.trim(),
          refundAmountNaira:
            escrowAction === "ESCROW_REFUND_PARTIAL" ? partialRefundNaira : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Escrow action failed" });
      } else {
        setNotice({ type: "ok", text: data.message ?? "Escrow action completed." });
        setEscrowOrder(null);
        loadOrders();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Global Orders, Split Payments &amp; Manual Escrow Control
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Master transaction ledger with Vendor/Dropshipper/Courier/Caterlog split breakdown, Monnify webhook logs, and Super Admin escrow override controls.
          </p>
        </div>
        <button
          onClick={() =>
            downloadCsv(
              `caterlog-orders-${new Date().toISOString().slice(0, 10)}.csv`,
              [
                "Order Code",
                "Channel",
                "Status",
                "Escrow Status",
                "Vendor",
                "Buyer Phone",
                "Total (NGN)",
                "Vendor Split (NGN)",
                "Reseller Split (NGN)",
                "Delivery Fee (NGN)",
                "Platform Fee (NGN)",
                "Gateway Ref",
                "Created At",
              ],
              orders.map((o) => [
                o.shortCode,
                o.channel,
                o.status,
                o.escrowStatus,
                o.vendor?.businessName ?? "",
                o.customer?.whatsappPhone ?? "",
                o.totalAmountNaira,
                o.vendorSplitNaira,
                o.resellerSplitNaira,
                o.shippingFeeNaira,
                o.platformFeeNaira,
                o.gatewayRef ?? "",
                o.createdAt,
              ])
            )
          }
          disabled={orders.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search order ID, vendor, buyer phone, waybill, or Monnify ref..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Order States</option>
          <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
          <option value="PAID">PAID</option>
          <option value="PROCESSING">PROCESSING</option>
          <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
          <option value="FULFILLED">FULFILLED</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="RETURN_TO_ORIGIN">RETURN_TO_ORIGIN</option>
          <option value="CANCELLED">CANCELLED</option>
          <option value="REFUNDED">REFUNDED</option>
        </select>
        <select
          value={escrowFilter}
          onChange={(e) => {
            setEscrowFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Escrow States</option>
          <option value="NONE">NONE (Instant Split)</option>
          <option value="HELD">HELD</option>
          <option value="FROZEN_DISPUTE">FROZEN_DISPUTE</option>
          <option value="RELEASED">RELEASED</option>
          <option value="REFUNDED_PARTIAL">REFUNDED_PARTIAL</option>
          <option value="REFUNDED_FULL">REFUNDED_FULL</option>
        </select>
        <select
          value={channelFilter}
          onChange={(e) => {
            setChannelFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Channels</option>
          <option value="WHATSAPP_CHAT">WHATSAPP_CHAT</option>
          <option value="WHATSAPP_STATUS">WHATSAPP_STATUS</option>
          <option value="WHATSAPP_CATALOG">WHATSAPP_CATALOG</option>
          <option value="INSTAGRAM_DM">INSTAGRAM_DM</option>
          <option value="WEB_STOREFRONT">WEB_STOREFRONT</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Order &amp; Channel</th>
                <th className="px-4 py-3.5">Vendor, Dropshipper &amp; Buyer</th>
                <th className="px-4 py-3.5">Full Financial Split</th>
                <th className="px-4 py-3.5">Order &amp; Escrow State</th>
                <th className="px-4 py-3.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    Loading global ledger...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    No orders match your filters.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-4 align-top">
                      <Link
                        href={`/admin/orders/${o.id}`}
                        className="font-mono font-bold text-emerald-700 hover:underline text-sm"
                      >
                        {o.shortCode}
                      </Link>
                      <div className="text-[11px] font-medium text-indigo-600 mt-0.5">
                        {o.channel}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(o.createdAt).toLocaleString()}
                      </div>
                    </td>

                    <td className="px-4 py-4 align-top space-y-1">
                      <div className="text-slate-900 font-semibold text-sm">
                        {o.vendor?.businessName ?? "Unknown Vendor"}
                      </div>
                      {o.isDropship && (
                        <div className="text-[11px] text-sky-700 font-medium">
                          Dropshipper: {o.dropshipperName ?? "Mirrored Reseller"}
                        </div>
                      )}
                      <div className="text-slate-500">
                        Buyer: {o.customer?.name ?? "Guest"} (
                        <span className="font-mono">{o.customer?.whatsappPhone ?? "—"}</span>)
                      </div>
                    </td>

                    <td className="px-4 py-4 align-top space-y-0.5 tabular-nums">
                      <div className="text-sm font-bold text-slate-900">
                        {formatNaira(o.totalAmountNaira)}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Vendor:{" "}
                        <span className="font-semibold text-emerald-700">
                          {formatNaira(o.vendorSplitNaira)}
                        </span>
                        {o.resellerSplitNaira > 0 && (
                          <>
                            {" "}
                            · Reseller:{" "}
                            <span className="font-semibold text-sky-700">
                              {formatNaira(o.resellerSplitNaira)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Delivery: {formatNaira(o.shippingFeeNaira)} · Caterlog Fee:{" "}
                        {formatNaira(o.platformFeeNaira)}
                      </div>
                      {o.refundedAmountNaira > 0 && (
                        <div className="text-[11px] font-semibold text-rose-600">
                          Refunded: {formatNaira(o.refundedAmountNaira)}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 align-top space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        <span className="inline-flex rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {o.status}
                        </span>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            ESCROW_BADGE[o.escrowStatus] ?? ESCROW_BADGE.NONE
                          }`}
                        >
                          Escrow: {o.escrowStatus}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        Ref: {o.gatewayRef ?? "No gateway ref"}
                      </div>
                      {o.escrowFrozenReason && (
                        <div className="text-[10px] text-rose-600">
                          Frozen: {o.escrowFrozenReason}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 align-top text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedWebhook(o)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 cursor-pointer"
                        >
                          <FileCode2 className="h-3 w-3" />
                          Webhook
                        </button>
                        {isSuperAdmin && (
                          <button
                            onClick={() => openEscrowModal(o)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            <ShieldAlert className="h-3 w-3 text-amber-400" />
                            Escrow Control
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount}{" "}
            orders)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Webhook Modal */}
      {selectedWebhook && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">
                Raw Webhook Inspector — {selectedWebhook.shortCode}
              </h3>
              <button
                onClick={() => setSelectedWebhook(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 text-xs text-emerald-300 font-mono">
              {JSON.stringify(
                selectedWebhook.webhookLog ?? { message: "No payment webhook recorded yet" },
                null,
                2
              )}
            </pre>
          </div>
        </div>
      )}

      {/* Manual Escrow Control Modal (SUPER_ADMIN only) */}
      {escrowOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Manual Escrow Control — {escrowOrder.shortCode}
                </h3>
                <p className="text-xs text-slate-500">
                  Total: {formatNaira(escrowOrder.totalAmountNaira)} (Delivery:{" "}
                  {formatNaira(escrowOrder.shippingFeeNaira)}) · Current Escrow:{" "}
                  <strong>{escrowOrder.escrowStatus}</strong>
                </p>
              </div>
              <button
                onClick={() => setEscrowOrder(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setEscrowAction("FORCE_PAYMENT_RECHECK")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left cursor-pointer ${
                  escrowAction === "FORCE_PAYMENT_RECHECK"
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Force Payment Re-Check</div>
                  <div className="text-[10px] opacity-75">Query Monnify immediately</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setEscrowAction("ESCROW_FREEZE")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left cursor-pointer ${
                  escrowAction === "ESCROW_FREEZE"
                    ? "border-rose-600 bg-rose-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Manual Escrow Freeze</div>
                  <div className="text-[10px] opacity-75">Lock funds for dispute</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setEscrowAction("ESCROW_RELEASE")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left cursor-pointer ${
                  escrowAction === "ESCROW_RELEASE"
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <Unlock className="h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Manual Escrow Release</div>
                  <div className="text-[10px] opacity-75">Payout vendor/dropshipper</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setEscrowAction("ESCROW_REFUND_PARTIAL")}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left cursor-pointer ${
                  escrowAction === "ESCROW_REFUND_PARTIAL"
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">Partial Refund</div>
                  <div className="text-[10px] opacity-75">Retain courier delivery fee</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setEscrowAction("ESCROW_REFUND_FULL")}
                className={`sm:col-span-2 flex items-center gap-2 rounded-xl border p-3 text-left cursor-pointer ${
                  escrowAction === "ESCROW_REFUND_FULL"
                    ? "border-purple-700 bg-purple-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">
                    Full Refund ({formatNaira(escrowOrder.totalAmountNaira)})
                  </div>
                  <div className="text-[10px] opacity-75">
                    Refund entire order &amp; mark status REFUNDED
                  </div>
                </div>
              </button>
            </div>

            {escrowAction === "ESCROW_REFUND_PARTIAL" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Partial Refund Amount (₦) — default retains ₦
                  {escrowOrder.shippingFeeNaira.toLocaleString()} delivery fee
                </label>
                <input
                  type="number"
                  min={1}
                  max={escrowOrder.totalAmountNaira}
                  value={partialRefundNaira}
                  onChange={(e) => setPartialRefundNaira(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mandatory Audit Reason
              </label>
              <input
                type="text"
                required
                value={escrowReason}
                onChange={(e) => setEscrowReason(e.target.value)}
                placeholder="e.g., Buyer rejected package at door; refunding product cost only"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEscrowOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || escrowReason.trim().length < 3}
                onClick={submitEscrowControl}
                className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {submitting ? "Applying..." : "Execute & Log to Audit Trail"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
