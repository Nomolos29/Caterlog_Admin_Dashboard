"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  ShoppingBag,
  Bot,
  LogOut,
  Save,
  UserCheck,
  Store,
  Truck,
  Tag,
  Link2,
  Users,
  Sparkles,
  Plus,
  Trash2,
  RotateCcw,
  Wifi,
  ShieldAlert,
} from "lucide-react";
import { useDialog } from "@/components/DialogProvider";

interface WorkspacePayload {
  adminRole: string;
  capabilities: {
    role: string;
    subscriptionPlan: string;
    canManageMasterProducts: boolean;
    canEditMirroredStock: boolean;
    canEditMirroredMarkup: boolean;
    canManageShippingZones: boolean;
    canManageMarketBoost: boolean;
    canManageTeam: boolean;
    canManagePaymentLinks: boolean;
    canManageDiscounts: boolean;
    canManageWhatsappBot: boolean;
  };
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
    trustLevel?: number;
  };
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    baseCity: string | null;
    baseState: string | null;
    whatsappPhone: string | null;
    instagramHandle: string | null;
    cacNumber: string | null;
    tinNumber: string | null;
    settlementBankName: string | null;
    settlementAccountNum: string | null;
    settlementAccountName: string | null;
    monnifySubAccountCode: string | null;
    copilotMode: string;
    copilotIdleSeconds: number;
    reservationTtlMinutes: number;
    verificationStatus: string;
    storePaused: boolean;
    conservatorshipActive: boolean;
    conservatorshipReason: string | null;
    products: Array<{
      id: string;
      skuCode: string;
      name: string;
      category: string | null;
      priceNaira: number;
      stockTotal: number;
      stockReserved: number;
      primaryImageUrl: string;
      isActive: boolean;
      isMirrored?: boolean;
    }>;
    mirroredListings?: Array<{
      id: string;
      skuCode: string;
      productName: string;
      vendorCostNaira: number;
      resellerPriceNaira: number;
      markupNaira: number;
      isActive: boolean;
    }>;
    orders: Array<{
      id: string;
      shortCode: string;
      status: string;
      escrowStatus: string;
      channel: string;
      totalNaira: number;
      deliveryAddress: string | null;
      courierProvider: string | null;
      waybillNumber: string | null;
      riderName: string | null;
      riderPhone: string | null;
      customer: { name: string | null; whatsappPhone: string } | null;
      createdAt: string;
    }>;
    shippingZones: Array<{
      id: string;
      name: string;
      feeNaira: number;
      estimatedDays: string | null;
      isActive: boolean;
    }>;
    discounts: Array<{
      id: string;
      code: string;
      type: string;
      value: number;
      usedCount: number;
      maxUses: number | null;
      isActive: boolean;
    }>;
    paymentLinks: Array<{
      id: string;
      slug: string;
      description: string | null;
      customerName: string | null;
      amountNaira: number;
      checkoutUrl: string;
      isActive: boolean;
      timesUsed: number;
    }>;
    chatSessions: Array<{
      id: string;
      buyerWhatsappPhone: string;
      buyerName: string | null;
      conversationState: string;
      copilotPaused: boolean;
      assistanceInquiry: string | null;
      assistanceRequestedAt: string | null;
      updatedAt: string;
    }>;
    customers: Array<{
      id: string;
      name: string | null;
      whatsappPhone: string;
      defaultAddress: string | null;
      totalOrdersCount: number;
      lifetimeSpendNaira: number;
    }>;
    teamMembers: Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      status: string;
    }>;
    marketBoost: {
      id: string;
      isPublished: boolean;
      category: string;
      description: string | null;
      moq: string;
      startingPriceNaira: number;
      allowInterstate: boolean;
      subscriptionPlan: string;
    } | null;
  } | null;
}

type TabKey = "PROFILE" | "PRODUCTS" | "ORDERS" | "WHATSAPP" | "COMMERCE" | "GROWTH";

export default function ImpersonatedWorkspacePage() {
  const router = useRouter();
  const dialog = useDialog();
  const [tab, setTab] = useState<TabKey>("PROFILE");
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Store Profile state
  const [profile, setProfile] = useState({
    businessName: "",
    baseCity: "",
    baseState: "",
    instagramHandle: "",
    cacNumber: "",
    tinNumber: "",
    reservationTtlMinutes: 15,
  });

  // Bot settings
  const [waPhoneId, setWaPhoneId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [copilotMode, setCopilotMode] = useState("FULL_AUTO");
  const [copilotIdle, setCopilotIdle] = useState(60);

  // New Product form
  const [newProd, setNewProd] = useState({
    name: "",
    skuCode: "",
    priceNaira: "",
    stockTotal: "10",
    category: "",
    primaryImageUrl: "",
  });

  // New Zone / Discount / Link / Team forms
  const [newZone, setNewZone] = useState({ name: "", feeNaira: "", estimatedDays: "1-2 days" });
  const [newDisc, setNewDisc] = useState({ code: "", type: "PERCENTAGE", value: "" });
  const [newLink, setNewLink] = useState({ description: "", amountNaira: "", customerName: "" });
  const [newMember, setNewMember] = useState({ name: "", email: "", role: "Store Attendant" });

  // Market Boost form
  const [mb, setMb] = useState({
    isPublished: false,
    category: "Fashion & Footwear",
    description: "",
    moq: "1 unit",
    startingPriceNaira: 3000,
    allowInterstate: false,
  });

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
        if (payload.vendor) {
          setCopilotMode(payload.vendor.copilotMode ?? "FULL_AUTO");
          setCopilotIdle(payload.vendor.copilotIdleSeconds ?? 60);
          setProfile({
            businessName: payload.vendor.businessName,
            baseCity: payload.vendor.baseCity ?? "",
            baseState: payload.vendor.baseState ?? "",
            instagramHandle: payload.vendor.instagramHandle ?? "",
            cacNumber: payload.vendor.cacNumber ?? "",
            tinNumber: payload.vendor.tinNumber ?? "",
            reservationTtlMinutes: payload.vendor.reservationTtlMinutes ?? 15,
          });
          if (payload.vendor.marketBoost) {
            setMb({
              isPublished: payload.vendor.marketBoost.isPublished,
              category: payload.vendor.marketBoost.category,
              description: payload.vendor.marketBoost.description ?? "",
              moq: payload.vendor.marketBoost.moq,
              startingPriceNaira: payload.vendor.marketBoost.startingPriceNaira,
              allowInterstate: payload.vendor.marketBoost.allowInterstate,
            });
          }
        }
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

  async function patchWorkspace(body: Record<string, unknown>, fallbackMsg?: string) {
    setNotice(null);
    const res = await fetch("/api/admin/impersonated-workspace", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Operation failed" });
      return false;
    }
    setNotice({ type: "ok", text: json.message || fallbackMsg || "Saved and logged to Audit Trail." });
    await loadWorkspace();
    return true;
  }

  async function exitImpersonation() {
    await fetch("/api/admin/impersonate", { method: "DELETE" });
    router.push("/admin/users");
    router.refresh();
  }

  async function pingWhatsapp() {
    if (!data) return;
    setNotice(null);
    const res = await fetch(`/api/admin/users/${data.user.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TEST_WHATSAPP" }),
    });
    const json = await res.json().catch(() => ({}));
    setNotice({
      type: res.ok && json.pingStatus === "CONNECTED" ? "ok" : "err",
      text: json.detail || json.error || `WhatsApp status: ${json.pingStatus}`,
    });
    await loadWorkspace();
  }

  async function toggleConservatorship(enable: boolean) {
    if (!data) return;
    let reason = "Lifting conservatorship";
    if (enable) {
      const r = await dialog.prompt({
        title: "Activate Emergency Conservatorship",
        description:
          "This immediately locks out the business owner, revokes their sessions, and gives Super Admin exclusive control.",
        inputLabel: "Audit Reason",
        placeholder: "e.g., Unresponsive vendor with active paid orders",
        inputType: "textarea",
        required: true,
        minLength: 4,
        confirmLabel: "Activate Conservatorship",
        tone: "danger",
      });
      if (!r) return;
      reason = r;
    } else {
      const ok = await dialog.confirm({
        title: "Lift Business Conservatorship?",
        description: "This will restore normal login access to the business owner.",
        confirmLabel: "Lift Conservatorship",
        tone: "warning",
      });
      if (!ok) return;
    }
    const res = await fetch(`/api/admin/users/${data.user.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "TOGGLE_CONSERVATORSHIP", enable, reason }),
    });
    const json = await res.json().catch(() => ({}));
    setNotice({ type: res.ok ? "ok" : "err", text: json.message || json.error });
    if (res.ok) await loadWorkspace();
  }

  async function editOrderLogistics(o: NonNullable<WorkspacePayload["vendor"]>["orders"][number]) {
    const waybill = await dialog.prompt({
      title: `Update Waybill for ${o.shortCode}`,
      description: "Enter waybill / tracking number (or leave blank).",
      inputLabel: "Waybill Number",
      defaultValue: o.waybillNumber ?? "",
      confirmLabel: "Next: Rider Name",
    });
    if (waybill === null) return;
    const riderName = await dialog.prompt({
      title: `Assign Rider for ${o.shortCode}`,
      inputLabel: "Rider Name",
      defaultValue: o.riderName ?? "",
      confirmLabel: "Next: Rider Phone",
    });
    if (riderName === null) return;
    const riderPhone = await dialog.prompt({
      title: `Rider Phone for ${o.shortCode}`,
      inputLabel: "Rider Phone",
      defaultValue: o.riderPhone ?? "",
      confirmLabel: "Save Delivery Details",
    });
    if (riderPhone === null) return;

    await patchWorkspace({
      action: "UPDATE_ORDER_LOGISTICS",
      orderId: o.id,
      waybillNumber: waybill,
      riderName,
      riderPhone,
    });
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
        Loading full merchant support workspace...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4">
        <UserCheck className="h-10 w-10 text-slate-300 mx-auto" />
        <p className="text-sm text-slate-600 max-w-md mx-auto">{emptyMessage}</p>
        <Link
          href="/admin/users"
          className="inline-flex items-center rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white"
        >
          Go to User Directory
        </Link>
      </div>
    );
  }

  const v = data.vendor;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-red-200 bg-gradient-to-r from-red-50 via-white to-white p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-red-600 text-white px-2.5 py-0.5 text-[10px] font-extrabold uppercase">
              Live Client Workspace
            </span>
            <span className="rounded-full bg-indigo-100 text-indigo-800 px-2.5 py-0.5 text-[10px] font-bold">
              Role: {data.capabilities?.role ?? data.user.role}
            </span>
            {data.capabilities?.subscriptionPlan && (
              <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-[10px] font-bold">
                Plan: {data.capabilities.subscriptionPlan}
              </span>
            )}
            {v?.storePaused && (
              <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                STORE PAUSED
              </span>
            )}
            {v?.conservatorshipActive && (
              <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-bold">
                CONSERVATORSHIP ACTIVE
              </span>
            )}
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 mt-1">
            {v?.businessName || data.user.fullName}
          </h1>
          <p className="text-xs text-slate-500">
            {data.user.email} · {data.user.phone} · KYC: <strong>{data.user.kycStatus}</strong> ·
            Trust Level <strong>{data.user.trustLevel ?? 0}</strong>
          </p>
        </div>
        <button
          onClick={exitImpersonation}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" /> Exit Impersonation
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {notice.text}
        </div>
      )}

      {!v ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          This user does not have a linked Vendor storefront record yet.
        </div>
      ) : (
        <>
          {/* Sticky 6-Tab Navigation */}
          <div className="sticky top-16 z-10 flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md p-1.5 shadow-sm">
            {[
              { k: "PROFILE", label: "Store Profile & Control", icon: Store },
              { k: "PRODUCTS", label: `Products (${v.products.length})`, icon: Package },
              { k: "ORDERS", label: `Orders (${v.orders.length})`, icon: ShoppingBag },
              { k: "WHATSAPP", label: `Bot & Chats (${v.chatSessions.length})`, icon: Bot },
              { k: "COMMERCE", label: "Shipping, Promos & Links", icon: Truck },
              { k: "GROWTH", label: "Market Boost, Team & Buyers", icon: Sparkles },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.k}
                  onClick={() => setTab(item.k as TabKey)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    tab === item.k
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: STORE PROFILE & EMERGENCY CONTROLS */}
          {tab === "PROFILE" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
                <div className="text-sm font-bold text-slate-900">
                  Business Profile &amp; Storefront Identity
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">Business Name</label>
                    <input
                      value={profile.businessName}
                      onChange={(e) => setProfile({ ...profile, businessName: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Base City</label>
                    <input
                      value={profile.baseCity}
                      onChange={(e) => setProfile({ ...profile, baseCity: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Base State</label>
                    <input
                      value={profile.baseState}
                      onChange={(e) => setProfile({ ...profile, baseState: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Instagram Handle</label>
                    <input
                      value={profile.instagramHandle}
                      onChange={(e) => setProfile({ ...profile, instagramHandle: e.target.value })}
                      placeholder="@storename"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">CAC Number</label>
                    <input
                      value={profile.cacNumber}
                      onChange={(e) => setProfile({ ...profile, cacNumber: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Cart Stock Reservation (mins)</label>
                    <input
                      type="number"
                      value={profile.reservationTtlMinutes}
                      onChange={(e) =>
                        setProfile({ ...profile, reservationTtlMinutes: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                </div>
                <button
                  onClick={() =>
                    patchWorkspace({ action: "UPDATE_STORE_PROFILE", ...profile })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> Save Store Profile
                </button>
              </div>

              {/* Settlement Bank Summary (Read-Only for Fiduciary Safety) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs space-y-2 shadow-xs">
                <div className="font-bold text-slate-900">
                  Settlement Bank &amp; Payout Account (Read-Only Guardrail)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-slate-600">
                  <div>
                    Bank: <strong>{v.settlementBankName ?? "Not linked"}</strong>
                  </div>
                  <div>
                    Account: <strong className="font-mono">{v.settlementAccountNum ?? "—"}</strong>{" "}
                    ({v.settlementAccountName ?? "—"})
                  </div>
                  <div>
                    Monnify Sub-Account:{" "}
                    <strong className="font-mono">{v.monnifySubAccountCode ?? "Pending"}</strong>
                  </div>
                </div>
              </div>

              {/* Emergency Store Pause & Conservatorship */}
              <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                    Emergency Storefront Pause &amp; Conservatorship
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pause new buyer orders or activate Conservatorship to lock out the owner while Caterlog Ops resolves open orders.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      patchWorkspace({
                        action: "TOGGLE_STORE_PAUSE",
                        paused: !v.storePaused,
                      })
                    }
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold text-white cursor-pointer ${
                      v.storePaused
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-amber-600 hover:bg-amber-700"
                    }`}
                  >
                    {v.storePaused ? "Resume Storefront" : "Pause Storefront"}
                  </button>
                  {data.adminRole === "SUPER_ADMIN" && (
                    <button
                      onClick={() => toggleConservatorship(!v.conservatorshipActive)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold text-white cursor-pointer ${
                        v.conservatorshipActive
                          ? "bg-slate-900 hover:bg-slate-800"
                          : "bg-rose-600 hover:bg-rose-700"
                      }`}
                    >
                      {v.conservatorshipActive
                        ? "Lift Conservatorship"
                        : "Activate Conservatorship"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRODUCTS & INVENTORY (Role & Mirrored-Inventory Aware) */}
          {tab === "PRODUCTS" && (
            <div className="space-y-6">
              {data.capabilities?.canManageMasterProducts ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Plus className="h-4 w-4 text-emerald-600" /> Add Master Product on Behalf of Vendor
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                    <input
                      value={newProd.name}
                      onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                      placeholder="Product Name *"
                      className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <input
                      type="number"
                      value={newProd.priceNaira}
                      onChange={(e) => setNewProd({ ...newProd, priceNaira: e.target.value })}
                      placeholder="Price (₦) *"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <input
                      type="number"
                      value={newProd.stockTotal}
                      onChange={(e) => setNewProd({ ...newProd, stockTotal: e.target.value })}
                      placeholder="Stock Qty"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <input
                      value={newProd.primaryImageUrl}
                      onChange={(e) => setNewProd({ ...newProd, primaryImageUrl: e.target.value })}
                      placeholder="Image URL (optional)"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <button
                      onClick={async () => {
                        const ok = await patchWorkspace({
                          action: "CREATE_PRODUCT",
                          ...newProd,
                        });
                        if (ok) {
                          setNewProd({
                            name: "",
                            skuCode: "",
                            priceNaira: "",
                            stockTotal: "10",
                            category: "",
                            primaryImageUrl: "",
                          });
                        }
                      }}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 cursor-pointer"
                    >
                      + Add Product
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-semibold text-amber-900">
                  Reseller / Dropshipper Account: Creating master products and editing supplier-owned inventory stock are locked. You can adjust resale markup prices and listing visibility below.
                </div>
              )}

              {/* Mirrored Dropship Listings (Supplier Inventory Read-Only) */}
              {(v.mirroredListings?.length ?? 0) > 0 && (
                <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-3 overflow-x-auto">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-slate-900">
                      Mirrored Dropship Listings ({v.mirroredListings?.length ?? 0})
                    </div>
                    <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                      Supplier Controls Stock · Markup Only
                    </span>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-3">Mirrored Product / SKU</th>
                        <th className="py-2 pr-3">Supplier Cost</th>
                        <th className="py-2 pr-3">Resale Price (₦)</th>
                        <th className="py-2 pr-3">Inventory</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Save</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(v.mirroredListings ?? []).map((ml) => (
                        <MirroredEditRow
                          key={ml.id}
                          listing={ml}
                          onSave={(listingId, resellerPriceNaira, isActive) =>
                            patchWorkspace({
                              action: "UPDATE_MIRRORED_LISTING",
                              listingId,
                              resellerPriceNaira,
                              isActive,
                            })
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {v.products.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs overflow-x-auto">
                  <div className="text-sm font-bold text-slate-900 mb-3">
                    Store Catalog Products ({v.products.length})
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 pr-3">Product / SKU</th>
                        <th className="py-2.5 pr-3">Price (₦)</th>
                        <th className="py-2.5 pr-3">Stock</th>
                        <th className="py-2.5 pr-3">Image URL</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {v.products.map((p) => (
                        <ProductEditRow
                          key={p.id}
                          product={p}
                          canDelete={Boolean(data.capabilities?.canManageMasterProducts) && !p.isMirrored}
                          onSave={(productId, priceNaira, stockTotal, primaryImageUrl, isActive) =>
                            patchWorkspace({
                              action: "UPDATE_PRODUCT",
                              productId,
                              priceNaira,
                              stockTotal,
                              primaryImageUrl,
                              isActive,
                            })
                          }
                          onDelete={async (productId, name) => {
                            const ok = await dialog.confirm({
                              title: `Remove ${name}?`,
                              description:
                                "If this product has past orders, it will be safely deactivated instead of hard-deleted.",
                              confirmLabel: "Remove Product",
                              tone: "danger",
                            });
                            if (ok) await patchWorkspace({ action: "DELETE_PRODUCT", productId });
                          }}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ORDERS & FULFILLMENT */}
          {tab === "ORDERS" && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5">Order</th>
                    <th className="py-2.5">Buyer</th>
                    <th className="py-2.5">Total</th>
                    <th className="py-2.5">Rider / Waybill</th>
                    <th className="py-2.5">Status</th>
                    <th className="py-2.5 text-right">Support Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {v.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 font-mono font-bold text-slate-900">
                        <Link href={`/admin/orders/${o.id}`} className="hover:text-indigo-600">
                          {o.shortCode}
                        </Link>
                      </td>
                      <td className="py-3">
                        <div className="font-semibold text-slate-800">
                          {o.customer?.name ?? "Buyer"}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {o.customer?.whatsappPhone ?? "—"}
                        </div>
                      </td>
                      <td className="py-3 font-bold tabular-nums">
                        ₦{o.totalNaira.toLocaleString()}
                      </td>
                      <td className="py-3 text-[11px] text-slate-600">
                        <div>WB: {o.waybillNumber ?? "Unassigned"}</div>
                        <div>
                          Rider: {o.riderName ?? "—"} {o.riderPhone ? `(${o.riderPhone})` : ""}
                        </div>
                      </td>
                      <td className="py-3">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2">
                        <button
                          onClick={() => editOrderLogistics(o)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                        >
                          Edit Rider/WB
                        </button>
                        {data.adminRole === "SUPER_ADMIN" && (
                          <select
                            value={o.status}
                            onChange={(e) =>
                              patchWorkspace({
                                action: "UPDATE_ORDER_STATUS",
                                orderId: o.id,
                                status: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                          >
                            <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
                            <option value="PAID">PAID</option>
                            <option value="PROCESSING">PROCESSING</option>
                            <option value="FULFILLED">FULFILLED</option>
                            <option value="DELIVERED">DELIVERED</option>
                            <option value="RETURN_TO_ORIGIN">RETURN_TO_ORIGIN</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: WHATSAPP BOT & LIVE BUYER CHAT SESSIONS */}
          {tab === "WHATSAPP" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-slate-900">
                    WhatsApp Cloud API &amp; Co-Pilot Configuration
                  </div>
                  <button
                    onClick={pingWhatsapp}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Wifi className="h-3.5 w-3.5" /> Live Meta Test Ping
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">Phone Number ID</label>
                    <input
                      value={waPhoneId}
                      onChange={(e) => setWaPhoneId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">WABA ID</label>
                    <input
                      value={wabaId}
                      onChange={(e) => setWabaId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Co-Pilot Mode</label>
                    <select
                      value={copilotMode}
                      onChange={(e) => setCopilotMode(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                    >
                      <option value="FULL_AUTO">FULL_AUTO</option>
                      <option value="COPILOT">COPILOT</option>
                      <option value="MANUAL">MANUAL</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Idle Auto-Reply (sec)</label>
                    <input
                      type="number"
                      value={copilotIdle}
                      onChange={(e) => setCopilotIdle(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                </div>
                <button
                  onClick={() =>
                    patchWorkspace({
                      action: "UPDATE_WEBHOOK_SETTINGS",
                      whatsappPhoneId: waPhoneId,
                      wabaId,
                      copilotMode,
                      copilotIdleSeconds: copilotIdle,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> Save Bot Settings
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="text-sm font-bold text-slate-900">
                  Active Buyer Chat Sessions — Unstick Bot Conversations ({v.chatSessions.length})
                </div>
                {v.chatSessions.length === 0 ? (
                  <p className="text-xs text-slate-400">No recent WhatsApp chat sessions.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {v.chatSessions.map((cs) => (
                      <div
                        key={cs.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {cs.buyerName || cs.buyerWhatsappPhone}{" "}
                            <span className="font-mono text-[11px] font-normal text-slate-500">
                              ({cs.buyerWhatsappPhone})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            State: <strong className="font-mono">{cs.conversationState}</strong> ·
                            Co-Pilot: <strong>{cs.copilotPaused ? "PAUSED" : "ACTIVE"}</strong>
                            {cs.assistanceInquiry && (
                              <span className="ml-2 text-rose-600 font-semibold">
                                Needs help: &ldquo;{cs.assistanceInquiry}&rdquo;
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            patchWorkspace({
                              action: "RESET_CHAT_SESSION",
                              chatSessionId: cs.id,
                              copilotPaused: false,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" /> Reset to IDLE &amp; Resume Bot
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: SHIPPING ZONES, DISCOUNTS & PAYMENT LINKS */}
          {tab === "COMMERCE" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Shipping Zones (Vendors & Hybrid only) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Truck className="h-4 w-4 text-violet-600" /> Shipping Zones
                </div>
                {!data.capabilities?.canManageShippingZones ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    Not available for Reseller accounts — fulfillment shipping zones are managed by the primary supplier or Caterlog Logistics.
                  </p>
                ) : (
                  <>
                    <div className="space-y-2 text-xs">
                      <input
                        value={newZone.name}
                        onChange={(e) => setNewZone({ ...newZone, name: e.target.value })}
                        placeholder="Zone (e.g. Lagos Island)"
                        className="w-full rounded-xl border border-slate-200 px-3 py-1.5"
                      />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={newZone.feeNaira}
                          onChange={(e) => setNewZone({ ...newZone, feeNaira: e.target.value })}
                          placeholder="Fee (₦)"
                          className="w-1/2 rounded-xl border border-slate-200 px-3 py-1.5"
                        />
                        <button
                          onClick={async () => {
                            const ok = await patchWorkspace({
                              action: "CREATE_SHIPPING_ZONE",
                              ...newZone,
                            });
                            if (ok) setNewZone({ name: "", feeNaira: "", estimatedDays: "1-2 days" });
                          }}
                          className="w-1/2 rounded-xl bg-slate-900 text-white font-bold py-1.5 cursor-pointer"
                        >
                          + Add Zone
                        </button>
                      </div>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs pt-2">
                      {v.shippingZones.map((z) => (
                        <div key={z.id} className="py-2 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-slate-900">{z.name}</div>
                            <div className="text-[11px] text-slate-500">
                              ₦{z.feeNaira.toLocaleString()}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              patchWorkspace({
                                action: "TOGGLE_SHIPPING_ZONE",
                                zoneId: z.id,
                                isActive: !z.isActive,
                              })
                            }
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
                  </>
                )}
              </div>

              {/* Promo Codes */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-amber-600" /> Promo Codes
                </div>
                <div className="space-y-2 text-xs">
                  <input
                    value={newDisc.code}
                    onChange={(e) => setNewDisc({ ...newDisc, code: e.target.value })}
                    placeholder="Code (e.g. SAVE10)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5 uppercase font-mono"
                  />
                  <div className="flex gap-2">
                    <select
                      value={newDisc.type}
                      onChange={(e) => setNewDisc({ ...newDisc, type: e.target.value })}
                      className="rounded-xl border border-slate-200 px-2 py-1.5"
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FLAT_KOBO">₦ Flat</option>
                    </select>
                    <input
                      type="number"
                      value={newDisc.value}
                      onChange={(e) => setNewDisc({ ...newDisc, value: e.target.value })}
                      placeholder="Value"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5"
                    />
                    <button
                      onClick={async () => {
                        const ok = await patchWorkspace({ action: "CREATE_DISCOUNT", ...newDisc });
                        if (ok) setNewDisc({ code: "", type: "PERCENTAGE", value: "" });
                      }}
                      className="rounded-xl bg-slate-900 text-white font-bold px-3 py-1.5 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 text-xs pt-2">
                  {v.discounts.map((d) => (
                    <div key={d.id} className="py-2 flex items-center justify-between">
                      <div>
                        <div className="font-mono font-bold text-slate-900">{d.code}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.type === "PERCENTAGE" ? `${d.value}%` : `₦${d.value}`} · Used{" "}
                          {d.usedCount}×
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          patchWorkspace({
                            action: "TOGGLE_DISCOUNT",
                            discountId: d.id,
                            isActive: !d.isActive,
                          })
                        }
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          d.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {d.isActive ? "ACTIVE" : "OFF"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payment Links */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Link2 className="h-4 w-4 text-sky-600" /> Quick Payment Links
                </div>
                <div className="space-y-2 text-xs">
                  <input
                    value={newLink.description}
                    onChange={(e) => setNewLink({ ...newLink, description: e.target.value })}
                    placeholder="Description (e.g. Custom Dress Deposit)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-1.5"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={newLink.amountNaira}
                      onChange={(e) => setNewLink({ ...newLink, amountNaira: e.target.value })}
                      placeholder="Amount (₦)"
                      className="w-1/2 rounded-xl border border-slate-200 px-3 py-1.5"
                    />
                    <button
                      onClick={async () => {
                        const ok = await patchWorkspace({
                          action: "CREATE_PAYMENT_LINK",
                          ...newLink,
                        });
                        if (ok) setNewLink({ description: "", amountNaira: "", customerName: "" });
                      }}
                      className="w-1/2 rounded-xl bg-sky-600 text-white font-bold py-1.5 cursor-pointer"
                    >
                      + Create Link
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 text-xs pt-2">
                  {v.paymentLinks.map((l) => (
                    <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {l.description || l.slug}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ₦{l.amountNaira.toLocaleString()} · {l.timesUsed} paid
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          patchWorkspace({
                            action: "TOGGLE_PAYMENT_LINK",
                            linkId: l.id,
                            isActive: !l.isActive,
                          })
                        }
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          l.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {l.isActive ? "LIVE" : "OFF"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: MARKET BOOST, TEAM MEMBERS & CUSTOMERS (Role & Tier Gated) */}
          {tab === "GROWTH" && (
            <div className="space-y-6">
              {data.capabilities?.canManageMarketBoost ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-fuchsia-600" /> Market Boost Wholesale Profile
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <input
                      value={mb.category}
                      onChange={(e) => setMb({ ...mb, category: e.target.value })}
                      placeholder="Category"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <input
                      value={mb.moq}
                      onChange={(e) => setMb({ ...mb, moq: e.target.value })}
                      placeholder="MOQ (e.g. 5 units)"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <input
                      type="number"
                      value={mb.startingPriceNaira}
                      onChange={(e) => setMb({ ...mb, startingPriceNaira: Number(e.target.value) })}
                      placeholder="Starting Price (₦)"
                      className="rounded-xl border border-slate-200 px-3 py-2"
                    />
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 font-semibold">
                        <input
                          type="checkbox"
                          checked={mb.isPublished}
                          onChange={(e) => setMb({ ...mb, isPublished: e.target.checked })}
                        />
                        Published
                      </label>
                      <label className="flex items-center gap-1.5 font-semibold">
                        <input
                          type="checkbox"
                          checked={mb.allowInterstate}
                          onChange={(e) => setMb({ ...mb, allowInterstate: e.target.checked })}
                        />
                        Interstate
                      </label>
                    </div>
                  </div>
                  <button
                    onClick={() => patchWorkspace({ action: "UPSERT_MARKET_BOOST", ...mb })}
                    className="rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Save Market Boost Listing
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  <strong>Market Boost Wholesale Pool:</strong> Locked for this account ({data.capabilities?.role} / {data.capabilities?.subscriptionPlan}). Only <strong>$15 Growth</strong> and <strong>$20 Pro Concierge</strong> Vendors can publish wholesale listings.
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Team Members */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-indigo-600" /> Store Team Members
                  </div>
                  {!data.capabilities?.canManageTeam ? (
                    <p className="text-xs text-slate-500">
                      Team attendants are only available on Vendor &amp; Hybrid accounts.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <input
                          value={newMember.name}
                          onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                          placeholder="Attendant Name"
                          className="rounded-xl border border-slate-200 px-3 py-1.5"
                        />
                        <input
                          value={newMember.email}
                          onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                          placeholder="Email"
                          className="rounded-xl border border-slate-200 px-3 py-1.5"
                        />
                        <button
                          onClick={async () => {
                            const ok = await patchWorkspace({
                              action: "ADD_TEAM_MEMBER",
                              ...newMember,
                            });
                            if (ok) setNewMember({ name: "", email: "", role: "Store Attendant" });
                          }}
                          className="rounded-xl bg-slate-900 text-white font-bold py-1.5 cursor-pointer"
                        >
                          + Add Staff
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        {v.teamMembers.map((m) => (
                          <div key={m.id} className="py-2 flex items-center justify-between">
                            <div>
                              <div className="font-semibold text-slate-900">{m.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {m.email} · {m.role}
                              </div>
                            </div>
                            <button
                              onClick={async () => {
                                const ok = await dialog.confirm({
                                  title: `Remove ${m.name}?`,
                                  description: "This attendant will immediately lose store access.",
                                  confirmLabel: "Remove",
                                  tone: "danger",
                                });
                                if (ok)
                                  await patchWorkspace({
                                    action: "REMOVE_TEAM_MEMBER",
                                    memberId: m.id,
                                  });
                              }}
                              className="rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-2 py-1 text-[10px] font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Top Customers */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="text-sm font-bold text-slate-900">
                    Top Store Customers ({v.customers.length})
                  </div>
                  <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                    {v.customers.map((c) => (
                      <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {c.name || c.whatsappPhone}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.whatsappPhone} · {c.totalOrdersCount} orders
                          </div>
                        </div>
                        <div className="font-bold text-emerald-700 tabular-nums">
                          ₦{c.lifetimeSpendNaira.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ProductEditRow({
  product,
  canDelete,
  onSave,
  onDelete,
}: {
  product: NonNullable<WorkspacePayload["vendor"]>["products"][number];
  canDelete: boolean;
  onSave: (
    id: string,
    price: number,
    stock: number,
    img: string,
    isActive: boolean
  ) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const [price, setPrice] = useState(product.priceNaira);
  const [stock, setStock] = useState(product.stockTotal);
  const [img, setImg] = useState(product.primaryImageUrl);
  const [active, setActive] = useState(product.isActive);
  const isMirrored = Boolean(product.isMirrored);

  return (
    <tr>
      <td className="py-2.5 pr-3">
        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
          {product.name}
          {isMirrored && (
            <span className="rounded bg-indigo-100 text-indigo-700 px-1.5 py-0.5 text-[9px] font-bold">
              MIRRORED
            </span>
          )}
        </div>
        <div className="font-mono text-[10px] text-slate-400">{product.skuCode}</div>
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="number"
          value={price}
          onChange={(e) => setPrice(Number(e.target.value))}
          className="w-24 rounded-lg border border-slate-200 px-2 py-1"
        />
      </td>
      <td className="py-2.5 pr-3">
        {isMirrored ? (
          <span
            title="Supplier-owned inventory — read only"
            className="inline-block rounded-lg bg-slate-100 border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-500"
          >
            {stock} (Locked)
          </span>
        ) : (
          <input
            type="number"
            value={stock}
            onChange={(e) => setStock(Number(e.target.value))}
            className="w-16 rounded-lg border border-slate-200 px-2 py-1"
          />
        )}
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="text"
          disabled={isMirrored}
          value={img}
          onChange={(e) => setImg(e.target.value)}
          className="w-44 rounded-lg border border-slate-200 px-2 py-1 font-mono text-[10px] disabled:bg-slate-50 disabled:text-slate-400"
        />
      </td>
      <td className="py-2.5 pr-3">
        <button
          onClick={() => setActive((v) => !v)}
          className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
            active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
          }`}
        >
          {active ? "ACTIVE" : "HIDDEN"}
        </button>
      </td>
      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
        <button
          onClick={() => onSave(product.id, price, isMirrored ? product.stockTotal : stock, img, active)}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
        >
          Save
        </button>
        {canDelete && (
          <button
            onClick={() => onDelete(product.id, product.name)}
            className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1 text-rose-600 cursor-pointer align-middle"
            title="Remove Product"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </td>
    </tr>
  );
}

function MirroredEditRow({
  listing,
  onSave,
}: {
  listing: NonNullable<NonNullable<WorkspacePayload["vendor"]>["mirroredListings"]>[number];
  onSave: (id: string, resellerPriceNaira: number, isActive: boolean) => void;
}) {
  const [resalePrice, setResalePrice] = useState(listing.resellerPriceNaira);
  const [active, setActive] = useState(listing.isActive);

  return (
    <tr>
      <td className="py-2.5 pr-3">
        <div className="font-semibold text-slate-900">{listing.productName}</div>
        <div className="font-mono text-[10px] text-slate-400">{listing.skuCode}</div>
      </td>
      <td className="py-2.5 pr-3 font-mono text-slate-600">
        ₦{listing.vendorCostNaira.toLocaleString()}
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="number"
          min={listing.vendorCostNaira}
          value={resalePrice}
          onChange={(e) => setResalePrice(Number(e.target.value))}
          className="w-24 rounded-lg border border-slate-200 px-2 py-1"
        />
      </td>
      <td className="py-2.5 pr-3">
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
          Supplier Controlled
        </span>
      </td>
      <td className="py-2.5 pr-3">
        <button
          onClick={() => setActive((v) => !v)}
          className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
            active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
          }`}
        >
          {active ? "ACTIVE" : "PAUSED"}
        </button>
      </td>
      <td className="py-2.5 text-right">
        <button
          onClick={() => onSave(listing.id, resalePrice, active)}
          className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
        >
          Save
        </button>
      </td>
    </tr>
  );
}
