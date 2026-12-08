"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Package,
  Truck,
  Landmark,
  History,
  FileCode2,
  ShieldAlert,
  RefreshCw,
} from "lucide-react";
import { useDialog } from "@/components/DialogProvider";

interface OrderDetailPayload {
  order: {
    id: string;
    shortCode: string;
    channel: string;
    status: string;
    escrowStatus: string;
    escrowFrozenReason: string | null;
    subtotalNaira: number;
    shippingFeeNaira: number;
    discountAmountNaira: number;
    totalAmountNaira: number;
    amountPaidNaira: number;
    refundedAmountNaira: number;
    deliveryAddress: string | null;
    waybillNumber: string | null;
    courierProvider: string | null;
    logisticsStatus: string | null;
    riderName: string | null;
    riderPhone: string | null;
    createdAt: string;
    Vendor: { id: string; businessName: string; slug: string; whatsappPhone: string | null };
    Customer: { name: string | null; whatsappPhone: string; defaultAddress: string | null };
    items: Array<{
      id: string;
      productNameSnap: string;
      variantNameSnap: string | null;
      quantity: number;
      unitPriceNaira: number;
      lineTotalNaira: number;
    }>;
    refunds: Array<{
      id: string;
      refundReference: string;
      amountNaira: number;
      reason: string | null;
      status: string;
      initiatedBy: string;
      createdAt: string;
    }>;
  };
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    ipAddress: string | null;
    createdAt: string;
    admin: { fullName: string; email: string; role: string };
  }>;
  webhooks: Array<{
    id: string;
    provider: string;
    eventType: string;
    status: string;
    receivedAt: string;
    payload: unknown;
  }>;
}

const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PARTIALLY_PAID",
  "PAID",
  "PROCESSING",
  "OUT_FOR_DELIVERY",
  "FULFILLED",
  "DELIVERED",
  "RETURN_TO_ORIGIN",
  "CANCELLED",
  "REFUNDED",
];

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const dialog = useDialog();
  const [data, setData] = useState<OrderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [overrideStatus, setOverrideStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/admin/orders/${params.id}`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
      setOverrideStatus(json.order?.status ?? "");
    }
    setLoading(false);
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function runEscrow(action: string) {
    const isDanger = action.includes("REFUND") || action === "ESCROW_FREEZE";
    const reason = await dialog.prompt({
      title: `Confirm ${action.replace(/_/g, " ")}`,
      description: "Provide an audit reason that will be permanently logged to AdminAuditLog.",
      inputLabel: "Audit Reason",
      placeholder: "e.g., Buyer dispute verified / courier confirmed delivery",
      inputType: "textarea",
      required: true,
      minLength: 3,
      confirmLabel: "Continue",
      tone: isDanger ? "danger" : "default",
    });
    if (!reason) return;
    let refundAmountNaira: number | undefined;
    if (action === "ESCROW_REFUND_PARTIAL") {
      const amt = await dialog.prompt({
        title: "Partial Refund Amount (NGN)",
        description: "Enter the exact Naira amount to refund (e.g., product cost minus delivery fee).",
        inputLabel: "Amount in Naira (₦)",
        placeholder: "e.g., 15000",
        inputType: "number",
        required: true,
        confirmLabel: "Issue Partial Refund",
        tone: "danger",
      });
      if (!amt) return;
      refundAmountNaira = Number(amt);
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${params.id}/escrow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, refundAmountNaira }),
      });
      const json = await res.json();
      setNotice({
        type: res.ok ? "ok" : "err",
        text: json.message || json.error || "Action processed",
      });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  async function runStatusOverride() {
    const reason = await dialog.prompt({
      title: `Override Order Status → ${overrideStatus}`,
      description: "Manually reconcile this order status. This action is permanently audited.",
      inputLabel: "Audit Reason",
      placeholder: "e.g., Manual reconciliation after Monnify confirmation",
      inputType: "textarea",
      required: true,
      minLength: 3,
      confirmLabel: "Override Status",
      tone: "warning",
    });
    if (!reason) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/orders/${params.id}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: overrideStatus, reason }),
      });
      const json = await res.json();
      setNotice({
        type: res.ok ? "ok" : "err",
        text: res.ok
          ? `Order status overridden to ${overrideStatus}.`
          : json.error || "Override failed",
      });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
        Loading 360° order details...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-3">
        <p className="text-sm text-slate-600">Order not found.</p>
        <Link href="/admin/orders" className="text-xs font-semibold text-emerald-700">
          ← Back to Orders
        </Link>
      </div>
    );
  }

  const { order, auditLogs, webhooks } = data;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/orders"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Global Orders &amp; Escrow
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold font-mono text-slate-900">
              {order.shortCode}
            </h1>
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {order.status}
            </span>
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              Escrow: {order.escrowStatus}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {order.channel} · Created {new Date(order.createdAt).toLocaleString()} · Vendor:{" "}
            <strong>{order.Vendor.businessName}</strong>
          </p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            ₦{order.totalAmountNaira.toLocaleString()}
          </div>
          <div className="text-xs text-emerald-700 font-medium">
            Paid: ₦{order.amountPaidNaira.toLocaleString()} · Delivery: ₦
            {order.shippingFeeNaira.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Super Admin Live Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            Super Admin Escrow &amp; Reconciliation Controls
          </div>
          <button
            onClick={load}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              notice.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={busy}
            onClick={() => runEscrow("FORCE_PAYMENT_RECHECK")}
            className="rounded-xl bg-sky-600 hover:bg-sky-700 text-white px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Force Monnify Re-Check
          </button>
          <button
            disabled={busy}
            onClick={() => runEscrow("ESCROW_FREEZE")}
            className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Freeze Escrow
          </button>
          <button
            disabled={busy}
            onClick={() => runEscrow("ESCROW_RELEASE")}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Release Escrow
          </button>
          <button
            disabled={busy}
            onClick={() => runEscrow("ESCROW_REFUND_PARTIAL")}
            className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Partial Refund
          </button>
          <button
            disabled={busy}
            onClick={() => runEscrow("ESCROW_REFUND_FULL")}
            className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            Full Refund + Restore Stock
          </button>

          <div className="flex items-center gap-1.5 ml-auto">
            <select
              value={overrideStatus}
              onChange={(e) => setOverrideStatus(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800"
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              disabled={busy || overrideStatus === order.status}
              onClick={runStatusOverride}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white px-3 py-2 text-xs font-bold cursor-pointer"
            >
              Override Status
            </button>
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
          <Package className="h-4 w-4 text-emerald-600" />
          Order Line Items ({order.items.length})
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {order.items.map((it) => (
            <div key={it.id} className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900">{it.productNameSnap}</div>
                {it.variantNameSnap && (
                  <div className="text-slate-500">{it.variantNameSnap}</div>
                )}
              </div>
              <div className="tabular-nums text-right">
                <div className="font-bold text-slate-900">
                  ₦{it.lineTotalNaira.toLocaleString()}
                </div>
                <div className="text-slate-400">
                  {it.quantity} × ₦{it.unitPriceNaira.toLocaleString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Logistics & Refunds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm mb-2">
            <Truck className="h-4 w-4 text-violet-600" />
            Buyer &amp; Logistics Details
          </div>
          <div>
            <span className="text-slate-400">Buyer:</span>{" "}
            <strong className="text-slate-900">
              {order.Customer.name ?? "Guest"} ({order.Customer.whatsappPhone})
            </strong>
          </div>
          <div>
            <span className="text-slate-400">Address:</span>{" "}
            {order.deliveryAddress ?? order.Customer.defaultAddress ?? "—"}
          </div>
          <div>
            <span className="text-slate-400">Courier / Waybill:</span>{" "}
            {order.courierProvider ?? "—"} ·{" "}
            <span className="font-mono">{order.waybillNumber ?? "Unassigned"}</span>
          </div>
          <div>
            <span className="text-slate-400">Rider:</span>{" "}
            {order.riderName ?? "Pending"} {order.riderPhone ? `(${order.riderPhone})` : ""}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm mb-2">
            <Landmark className="h-4 w-4 text-rose-600" />
            Refunds History ({order.refunds.length})
          </div>
          {order.refunds.length === 0 ? (
            <p className="text-slate-400">No refunds issued for this order.</p>
          ) : (
            order.refunds.map((r) => (
              <div key={r.id} className="rounded-xl bg-rose-50/70 border border-rose-200 p-3">
                <div className="flex justify-between font-semibold text-rose-800">
                  <span className="font-mono">{r.refundReference}</span>
                  <span>₦{r.amountNaira.toLocaleString()}</span>
                </div>
                <div className="text-rose-700 mt-0.5">{r.reason ?? "—"}</div>
                <div className="text-[10px] text-rose-500 mt-0.5">
                  By {r.initiatedBy} · {new Date(r.createdAt).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Order Audit Trail & Webhooks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
            <History className="h-4 w-4 text-emerald-600" />
            Admin Actions on This Order
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-400">No admin overrides logged.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="py-2">
                  <div className="font-mono font-semibold text-emerald-700">{l.action}</div>
                  {l.reason && <div className="text-slate-700">{l.reason}</div>}
                  <div className="text-[10px] text-slate-400">
                    {l.admin.email} · {new Date(l.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
            <FileCode2 className="h-4 w-4 text-indigo-600" />
            Webhook Logs ({webhooks.length})
          </div>
          {webhooks.length === 0 ? (
            <p className="text-xs text-slate-400">No webhook logs recorded.</p>
          ) : (
            webhooks.map((w) => (
              <div key={w.id} className="rounded-xl bg-slate-950 p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                <div className="text-slate-400 mb-1">
                  {w.provider} · {w.eventType} ({w.status})
                </div>
                <pre>{JSON.stringify(w.payload, null, 2)}</pre>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
