"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Package, ShoppingBag, Bot, LogOut, Save, UserCheck } from "lucide-react";

interface WorkspacePayload {
  user: {
    id: string;
    email: string;
    phone: string;
    fullName: string;
    businessName: string | null;
    role: string;
    whatsappNumber: string | null;
    whatsappPhoneId: string | null;
    wabaId: string | null;
    whatsappStatus: string;
    kycStatus: string;
  };
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    copilotMode: string;
    copilotIdleSeconds: number;
    reservationTtlMinutes: number;
    verificationStatus: string;
    storePaused?: boolean;
    conservatorshipActive?: boolean;
    conservatorshipReason?: string | null;
    shippingZones?: Array<{
      id: string;
      name: string;
      feeNaira: number;
      estimatedDays: string | null;
      isActive: boolean;
    }>;
    discounts?: Array<{
      id: string;
      code: string;
      type: string;
      value: number;
      usedCount: number;
      isActive: boolean;
    }>;
    teamMembers?: Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      status: string;
    }>;
    products: Array<{
      id: string;
      skuCode: string;
      name: string;
      priceNaira: number;
      stockTotal: number;
      stockReserved: number;
      primaryImageUrl: string;
      isActive: boolean;
    }>;
    orders: Array<{
      id: string;
      shortCode: string;
      status: string;
      channel: string;
      totalNaira: number;
      customer: { name: string | null; whatsappPhone: string } | null;
    }>;
  } | null;
}

export default function ImpersonatedWorkspacePage() {
  const router = useRouter();
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [waPhoneId, setWaPhoneId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [copilotMode, setCopilotMode] = useState("FULL_AUTO");
  const [copilotIdle, setCopilotIdle] = useState(60);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/impersonated-workspace");
      if (res.ok) {
        const payload: WorkspacePayload = await res.json();
        setData(payload);
        setEmptyMessage(null);
        setWaPhoneId(payload.user.whatsappPhoneId ?? "");
        setWabaId(payload.user.wabaId ?? "");
        setCopilotMode(payload.vendor?.copilotMode ?? "FULL_AUTO");
        setCopilotIdle(payload.vendor?.copilotIdleSeconds ?? 60);
      } else {
        const err = await res.json().catch(() => ({}));
        setData(null);
        setEmptyMessage(
          err.error ?? "No active impersonation session. Select a user from the Users Directory."
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  async function exitImpersonation() {
    await fetch("/api/admin/impersonate", { method: "DELETE" });
    router.push("/admin/users");
    router.refresh();
  }

  async function saveWebhookSettings() {
    if (!data) return;
    const res = await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_WEBHOOK_SETTINGS",
        vendorId: data.vendor?.id,
        whatsappPhoneId: waPhoneId,
        wabaId,
        copilotMode,
        copilotIdleSeconds: copilotIdle,
      }),
    });
    if (res.ok) {
      setNotice("Webhook & Co-Pilot settings updated and logged to AdminAuditLog.");
      loadWorkspace();
    }
  }

  async function updateProduct(
    productId: string,
    priceNaira: number,
    stockTotal: number,
    primaryImageUrl: string
  ) {
    const res = await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_PRODUCT",
        productId,
        priceNaira,
        stockTotal,
        primaryImageUrl,
      }),
    });
    if (res.ok) {
      setNotice("Product updated on behalf of user (logged to AdminAuditLog).");
      loadWorkspace();
    }
  }

  async function updateOrderState(orderId: string, status: string) {
    const res = await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_ORDER_STATUS",
        orderId,
        status,
      }),
    });
    if (res.ok) {
      setNotice(`Order state updated to ${status} (logged to AdminAuditLog).`);
      loadWorkspace();
    } else {
      const err = await res.json().catch(() => ({}));
      setNotice(err.error || "Failed to update order status");
    }
  }

  async function toggleStorePause(paused: boolean) {
    const res = await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_STORE_PAUSE", paused }),
    });
    if (res.ok) {
      setNotice(paused ? "Storefront paused immediately." : "Storefront resumed.");
      loadWorkspace();
    }
  }

  async function toggleConservatorship(enable: boolean) {
    if (!data) return;
    const reason = enable
      ? window.prompt("Reason for activating Emergency Conservatorship (locks out owner):")
      : "Lifting conservatorship";
    if (enable && (!reason || reason.trim().length < 4)) return;
    const res = await fetch(`/api/admin/users/${data.user.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_CONSERVATORSHIP", enable, reason }),
    });
    const json = await res.json().catch(() => ({}));
    setNotice(json.message || json.error || "Updated conservatorship");
    if (res.ok) loadWorkspace();
  }

  async function toggleZone(zoneId: string, isActive: boolean) {
    await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_SHIPPING_ZONE", zoneId, isActive }),
    });
    loadWorkspace();
  }

  async function toggleDiscount(discountId: string, isActive: boolean) {
    await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_DISCOUNT", discountId, isActive }),
    });
    loadWorkspace();
  }

  async function removeTeamMember(memberId: string) {
    if (!window.confirm("Remove this team member from the store?")) return;
    await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REMOVE_TEAM_MEMBER", memberId }),
    });
    loadWorkspace();
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Loading impersonation support workspace...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4 max-w-lg mx-auto">
        <div className="h-11 w-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
          <UserCheck className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            No Active Impersonation Session
          </h2>
          <p className="text-xs text-slate-500">
            {emptyMessage ?? "Select a merchant or dropshipper from the Users Directory to start a 30-minute audited support session."}
          </p>
        </div>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition"
        >
          Open Users Directory
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Support Impersonation Mode
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {data.user.businessName || data.user.fullName}
          </h1>
          <p className="text-sm text-slate-500">
            {data.user.email} · {data.user.phone} · Role:{" "}
            <span className="text-indigo-700 font-semibold">{data.user.role}</span>
          </p>
        </div>
        <button
          onClick={exitImpersonation}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 shadow-xs cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Exit Impersonation
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Webhook & Co-Pilot Support Editor */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Fix WhatsApp Cloud API &amp; Co-Pilot Configuration
            </h2>
          </div>
          <button
            onClick={saveWebhookSettings}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Save Webhook Config
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Meta Phone Number ID</label>
            <input
              type="text"
              value={waPhoneId}
              onChange={(e) => setWaPhoneId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">WABA ID</label>
            <input
              type="text"
              value={wabaId}
              onChange={(e) => setWabaId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Co-Pilot Mode</label>
            <select
              value={copilotMode}
              onChange={(e) => setCopilotMode(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
            >
              <option value="FULL_AUTO">FULL_AUTO</option>
              <option value="COPILOT">COPILOT</option>
              <option value="MANUAL">MANUAL</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Idle Takeover (Seconds)</label>
            <input
              type="number"
              value={copilotIdle}
              onChange={(e) => setCopilotIdle(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
            />
          </div>
        </div>
      </div>

      {data.vendor && (
        <>
          {/* Editable Catalog */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Package className="h-4 w-4 text-sky-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Fix Vendor Catalog (Stock, Price &amp; Image URL)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5">SKU &amp; Product</th>
                    <th className="py-2.5">Price (₦)</th>
                    <th className="py-2.5">Stock Total</th>
                    <th className="py-2.5">Image URL</th>
                    <th className="py-2.5 text-right">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.vendor.products.map((p) => (
                    <ProductEditRow key={p.id} product={p} onSave={updateProduct} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Resolve Orders */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <ShoppingBag className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Resolve Vendor Orders
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5">Order Ref</th>
                    <th className="py-2.5">Customer</th>
                    <th className="py-2.5">Amount</th>
                    <th className="py-2.5">Current State</th>
                    <th className="py-2.5 text-right">Quick Override</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.vendor.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 font-mono font-semibold text-slate-900">
                        {o.shortCode}
                      </td>
                      <td className="py-3 text-slate-600">
                        {o.customer?.name ?? "Guest"} ({o.customer?.whatsappPhone ?? "—"})
                      </td>
                      <td className="py-3 font-semibold text-slate-900">
                        ₦{o.totalNaira.toLocaleString()}
                      </td>
                      <td className="py-3">
                        <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <select
                          value={o.status}
                          onChange={(e) => updateOrderState(o.id, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800"
                        >
                          <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
                          <option value="PAID">PAID</option>
                          <option value="PROCESSING">PROCESSING</option>
                          <option value="FULFILLED">FULFILLED</option>
                          <option value="DELIVERED">DELIVERED</option>
                          <option value="RETURN_TO_ORIGIN">RETURN_TO_ORIGIN</option>
                          <option value="CANCELLED">CANCELLED</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Full Business Control: Conservatorship, Store Pause, Zones, Discounts & Team */}
          <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Full Business Control &amp; Emergency Conservatorship
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pause the storefront or activate Conservatorship to lock out the owner while Caterlog Ops fulfills or refunds open orders.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleStorePause(!data.vendor?.storePaused)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    data.vendor.storePaused
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "bg-amber-600 text-white hover:bg-amber-700"
                  }`}
                >
                  {data.vendor.storePaused ? "Resume Storefront" : "Pause Storefront"}
                </button>
                <button
                  onClick={() => toggleConservatorship(!data.vendor?.conservatorshipActive)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    data.vendor.conservatorshipActive
                      ? "bg-slate-900 text-white hover:bg-slate-800"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  }`}
                >
                  {data.vendor.conservatorshipActive
                    ? "Lift Conservatorship"
                    : "Activate Conservatorship (Lock Owner)"}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Shipping Zones */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                Shipping Zones ({data.vendor.shippingZones?.length ?? 0})
              </div>
              {(data.vendor.shippingZones ?? []).length === 0 ? (
                <p className="text-xs text-slate-400">No shipping zones configured.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {(data.vendor.shippingZones ?? []).map((z) => (
                    <div key={z.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900">{z.name}</div>
                        <div className="text-[11px] text-slate-500">
                          ₦{z.feeNaira.toLocaleString()} {z.estimatedDays ? `· ${z.estimatedDays}` : ""}
                        </div>
                      </div>
                      <button
                        onClick={() => toggleZone(z.id, !z.isActive)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          z.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {z.isActive ? "ACTIVE" : "PAUSED"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Discounts */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                Promo Codes &amp; Discounts ({data.vendor.discounts?.length ?? 0})
              </div>
              {(data.vendor.discounts ?? []).length === 0 ? (
                <p className="text-xs text-slate-400">No discount codes created.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {(data.vendor.discounts ?? []).map((d) => (
                    <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-slate-900">{d.code}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.type} · Used {d.usedCount}×
                        </div>
                      </div>
                      <button
                        onClick={() => toggleDiscount(d.id, !d.isActive)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          d.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {d.isActive ? "ACTIVE" : "DISABLED"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Team Members */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                Store Team Members ({data.vendor.teamMembers?.length ?? 0})
              </div>
              {(data.vendor.teamMembers ?? []).length === 0 ? (
                <p className="text-xs text-slate-400">No store attendants invited.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {(data.vendor.teamMembers ?? []).map((m) => (
                    <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{m.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {m.email} · {m.role}
                        </div>
                      </div>
                      <button
                        onClick={() => removeTeamMember(m.id)}
                        className="rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-2 py-1 text-[10px] font-bold cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ProductEditRow({
  product,
  onSave,
}: {
  product: {
    id: string;
    skuCode: string;
    name: string;
    priceNaira: number;
    stockTotal: number;
    primaryImageUrl: string;
  };
  onSave: (id: string, price: number, stock: number, imageUrl: string) => void;
}) {
  const [price, setPrice] = useState(product.priceNaira);
  const [stock, setStock] = useState(product.stockTotal);
  const [img, setImg] = useState(product.primaryImageUrl);

  return (
    <tr>
      <td className="py-2.5 pr-3">
        <div className="font-semibold text-slate-900">{product.name}</div>
        <div className="font-mono text-[11px] text-slate-400">{product.skuCode}</div>
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="number"
          value={price}
          onChange={(e) => setPrice(Number(e.target.value))}
          className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-900"
        />
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="number"
          value={stock}
          onChange={(e) => setStock(Number(e.target.value))}
          className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-900"
        />
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="text"
          value={img}
          onChange={(e) => setImg(e.target.value)}
          className="w-56 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 font-mono text-[11px]"
        />
      </td>
      <td className="py-2.5 text-right">
        <button
          onClick={() => onSave(product.id, price, stock, img)}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
        >
          Update
        </button>
      </td>
    </tr>
  );
}
