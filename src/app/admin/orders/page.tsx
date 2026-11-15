"use client";

import { useEffect, useState, useCallback } from "react";
import { Search, FileCode2, RefreshCw, X } from "lucide-react";

interface OrderRow {
  id: string;
  shortCode: string;
  channel: string;
  status: string;
  createdAt: string;
  totalAmountNaira: number;
  amountPaidNaira: number;
  vendorSplitNaira: number;
  resellerSplitNaira: number;
  platformFeeNaira: number;
  gatewayRef: string | null;
  vendor: { id: string; businessName: string; role: string } | null;
  customer: { name: string | null; whatsappPhone: string } | null;
  webhookLog: {
    providerTransactionRef: string;
    paymentMethod: string;
    webhookSignatureValid: boolean;
    serverVerifiedAt: string;
    rawVerificationJson: unknown;
  } | null;
}

function formatNaira(n: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(n);
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedWebhook, setSelectedWebhook] = useState<OrderRow | null>(null);
  const [reconcileOrder, setReconcileOrder] = useState<OrderRow | null>(null);
  const [newStatus, setNewStatus] = useState("PAID");
  const [reconcileReason, setReconcileReason] = useState("Webhook timeout manual reconciliation");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (statusFilter) params.set("status", statusFilter);
      if (channelFilter) params.set("channel", channelFilter);

      const res = await fetch(`/api/admin/orders?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, channelFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function submitReconcile() {
    if (!reconcileOrder) return;
    const res = await fetch(`/api/admin/orders/${reconcileOrder.id}/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus, reason: reconcileReason }),
    });
    if (res.ok) {
      setReconcileOrder(null);
      loadOrders();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Global Orders &amp; Split-Payment Ledger
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Cross-tenant order telemetry, Monnify split calculations, raw webhook verification logs, and manual reconciliation.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search order ref, vendor, buyer phone, or gateway ref..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-emerald-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Statuses</option>
          <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
          <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
          <option value="PAID">PAID</option>
          <option value="PROCESSING">PROCESSING</option>
          <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
          <option value="FULFILLED">FULFILLED</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="RETURN_TO_ORIGIN">RETURN_TO_ORIGIN</option>
          <option value="CANCELLED">CANCELLED</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="REFUNDED">REFUNDED</option>
        </select>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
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

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3.5">Order Ref &amp; Channel</th>
                <th className="px-5 py-3.5">Vendor &amp; Buyer</th>
                <th className="px-5 py-3.5">Total / Split Breakdown</th>
                <th className="px-5 py-3.5">Gateway Ref &amp; State</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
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
                    No orders found.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-5 py-4 align-top">
                      <div className="font-mono font-semibold text-slate-900 text-sm">
                        {o.shortCode}
                      </div>
                      <div className="text-[11px] font-medium text-indigo-600 mt-0.5">
                        {o.channel}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(o.createdAt).toLocaleString()}
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top space-y-1">
                      <div className="text-slate-900 font-semibold text-sm">
                        {o.vendor?.businessName ?? "Unknown Vendor"}
                      </div>
                      <div className="text-slate-500">
                        Buyer: {o.customer?.name ?? "Guest"} ({o.customer?.whatsappPhone ?? "—"})
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top space-y-0.5 tabular-nums">
                      <div className="text-sm font-bold text-slate-900">
                        {formatNaira(o.totalAmountNaira)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Vendor: <span className="font-semibold text-emerald-700">{formatNaira(o.vendorSplitNaira)}</span> · Reseller:{" "}
                        <span className="font-semibold text-sky-700">{formatNaira(o.resellerSplitNaira)}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Platform Fee: {formatNaira(o.platformFeeNaira)}
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top space-y-1">
                      <span className="inline-flex rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {o.status}
                      </span>
                      <div className="text-[11px] font-mono text-slate-500">
                        {o.gatewayRef ?? "No gateway ref"}
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => setSelectedWebhook(o)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 cursor-pointer"
                        >
                          <FileCode2 className="h-3 w-3" />
                          Webhook
                        </button>
                        <button
                          onClick={() => {
                            setReconcileOrder(o);
                            setNewStatus(o.status);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Reconcile
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Webhook Modal */}
      {selectedWebhook && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">
                Webhook Verification Log — {selectedWebhook.shortCode}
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

      {/* Reconcile Modal */}
      {reconcileOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Reconcile Order {reconcileOrder.shortCode}
              </h3>
              <button
                onClick={() => setReconcileOrder(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Order State
              </label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
                <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
                <option value="PAID">PAID</option>
                <option value="PROCESSING">PROCESSING</option>
                <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                <option value="FULFILLED">FULFILLED</option>
                <option value="DELIVERED">DELIVERED</option>
                <option value="RETURN_TO_ORIGIN">RETURN_TO_ORIGIN</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Audit Reason
              </label>
              <input
                type="text"
                value={reconcileReason}
                onChange={(e) => setReconcileReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setReconcileOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={submitReconcile}
                className="rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm &amp; Log Override
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
