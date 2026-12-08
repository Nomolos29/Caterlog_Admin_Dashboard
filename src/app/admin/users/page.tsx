"use client";

import { useEffect, useState, useCallback, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  UserCheck,
  ArrowRight,
  ShieldCheck,
  Clock,
  Wifi,
  UserPlus,
  X,
  KeyRound,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Trash2,
  ShieldAlert,
  Eye,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { ActionMenu, type ActionMenuItem } from "@/components/ActionMenu";
import { useDialog } from "@/components/DialogProvider";

interface UserRow {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  businessName: string | null;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  passwordStatus: string;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  loginCount: number;
  whatsappPhoneId: string | null;
  whatsappStatus: "CONNECTED" | "TOKEN_EXPIRED" | "DISCONNECTED" | "PENDING_SETUP";
  kycStatus: string;
  trustLevel: number;
  subscriptionTier: string | null;
  subscriptionStatus: string;
  subscriptionPaidNgn: number;
  subscriptionRenewsAt: string | null;
  createdAt: string;
}

const TIER_LABELS: Record<string, string> = {
  RESELLER_5: "$5 Reseller",
  STANDARD_10: "$10 Standard",
  GROWTH_15: "$15 Growth",
  PRO_CONCIERGE_20: "$20 Pro Concierge",
};

const TRUST_LABELS: Record<number, { label: string; style: string }> = {
  0: { label: "Level 0 (Delivery)", style: "bg-slate-100 text-slate-700 border-slate-200" },
  1: { label: "Level 1 (Pickup)", style: "bg-sky-50 text-sky-700 border-sky-200" },
  2: { label: "Level 2 (Instant)", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

export default function AdminUsersTablePage() {
  const router = useRouter();
  const dialog = useDialog();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [scope, setScope] = useState<"platform" | "staff">("platform");
  const [adminRole, setAdminRole] = useState<string>("SUPER_ADMIN");
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [waFilter, setWaFilter] = useState("");
  const [trustFilter, setTrustFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Create user modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newBusinessName, setNewBusinessName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState("VENDOR");
  const [createError, setCreateError] = useState<string | null>(null);

  // Impersonation reason modal
  const [impTarget, setImpTarget] = useState<UserRow | null>(null);
  const [impReason, setImpReason] = useState("");
  const [impError, setImpError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("scope", scope);
      params.set("page", String(page));
      params.set("pageSize", "20");
      if (q) params.set("q", q);
      if (roleFilter) params.set("role", roleFilter);
      if (waFilter) params.set("whatsappStatus", waFilter);
      if (trustFilter !== "") params.set("trustLevel", trustFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users ?? []);
        setAdminRole(data.currentAdminRole ?? "SUPER_ADMIN");
        setTotalPages(data.pagination?.totalPages ?? 1);
        setTotalCount(data.pagination?.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [scope, q, roleFilter, waFilter, trustFilter, page]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadUsers();
    }, 200);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const isSuperAdmin = adminRole === "SUPER_ADMIN";
  const canImpersonate = adminRole === "SUPER_ADMIN" || adminRole === "SUPPORT_AGENT";

  async function submitImpersonation(e: FormEvent) {
    e.preventDefault();
    if (!impTarget) return;
    setImpError(null);
    const res = await fetch("/api/admin/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: impTarget.id,
        reason: impReason.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setImpError(data.error ?? "Failed to start impersonation");
      return;
    }
    setImpTarget(null);
    setImpReason("");
    router.push("/admin/impersonated");
    router.refresh();
  }

  async function quickAction(
    user: UserRow,
    action:
      | "SUSPEND"
      | "REACTIVATE"
      | "RESET_PASSWORD"
      | "BAN"
      | "DELETE_ACCOUNT"
      | "TOGGLE_CONSERVATORSHIP"
  ) {
    let reason: string | undefined;
    let enable: boolean | undefined;

    if (action === "BAN") {
      const r = await dialog.prompt({
        title: "Permanent Ban & Blacklist",
        description: `Permanently ban ${user.businessName || user.fullName} (${user.email}), disable their store/bot, and blacklist their identifiers.`,
        inputLabel: "Mandatory Audit Reason",
        placeholder: "e.g., Confirmed buyer fraud / fake payment receipts",
        inputType: "textarea",
        required: true,
        minLength: 4,
        confirmLabel: "Ban & Blacklist",
        tone: "danger",
      });
      if (!r) return;
      reason = r;
    } else if (action === "DELETE_ACCOUNT") {
      const ok = await dialog.confirm({
        title: `Delete ${user.businessName || user.fullName}?`,
        description:
          "• 0 financial records → Permanently Hard-Deleted to reclaim DB space.\n• ≥1 orders/payouts → Soft-Deleted & PII Anonymized (financial ledger preserved for CBN/FIRS compliance).",
        confirmLabel: "Proceed with Deletion",
        tone: "danger",
      });
      if (!ok) return;
      reason = "Super Admin requested account deletion";
    } else if (action === "TOGGLE_CONSERVATORSHIP") {
      const r = await dialog.prompt({
        title: "Activate Emergency Conservatorship",
        description: `Lock out ${user.businessName || user.fullName} and grant exclusive business control to Super Admin.`,
        inputLabel: "Audit Reason",
        placeholder: "e.g., Unresponsive vendor with open paid orders",
        inputType: "textarea",
        required: true,
        minLength: 4,
        confirmLabel: "Take Full Control",
        tone: "warning",
      });
      if (!r) return;
      reason = r;
      enable = true;
    }

    setNotice(null);
    const res = await fetch(`/api/admin/users/${user.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason, enable }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: data.error ?? "Action failed" });
      return;
    }
    if (action === "RESET_PASSWORD" && data.temporaryPassword) {
      setNotice({
        type: "ok",
        text: `Temporary password for ${user.email}: ${data.temporaryPassword}`,
      });
    } else {
      setNotice({
        type: "ok",
        text:
          data.message ||
          `${action} completed for ${user.businessName || user.fullName}.`,
      });
    }
    loadUsers();
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newFullName,
        businessName: newBusinessName,
        email: newEmail,
        phone: newPhone,
        role: newRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCreateError(data.error ?? "Failed to create user");
      return;
    }
    setShowCreateModal(false);
    setNewFullName("");
    setNewBusinessName("");
    setNewEmail("");
    setNewPhone("");
    if (data.temporaryPassword) {
      setNotice({
        type: "ok",
        text: `Staff account created! Temp password: ${data.temporaryPassword} — ${
          data.emailStatus?.detail ?? "First-login password change + 2FA pop-up enabled."
        }`,
      });
    } else {
      setNotice({ type: "ok", text: "User account created and synced to database." });
    }
    loadUsers();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            User Directory &amp; Login Sync Monitor
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time directory of Caterlog merchants, dropshippers, subscriptions, payout trust tiers, and login telemetry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-medium text-slate-700 shadow-xs">
            Total Matched: <strong className="text-slate-900">{totalCount}</strong>
          </span>
          <button
            onClick={() =>
              downloadCsv(
                `caterlog-users-${new Date().toISOString().slice(0, 10)}.csv`,
                ["Name", "Business", "Email", "Phone", "Role", "Status", "KYC", "Trust Level", "Subscription", "WhatsApp", "Logins"],
                users.map((u) => [
                  u.fullName,
                  u.businessName ?? "",
                  u.email,
                  u.phone,
                  u.role,
                  u.isActive ? "Active" : "Suspended",
                  u.kycStatus,
                  `Level ${u.trustLevel}`,
                  u.subscriptionTier ?? "FREE",
                  u.whatsappStatus,
                  u.loginCount,
                ])
              )
            }
            disabled={users.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-emerald-800 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Provision User
            </button>
          )}
        </div>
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
          <button
            onClick={() => setNotice(null)}
            className="underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Platform Users vs Internal Staff Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          onClick={() => {
            setScope("platform");
            setRoleFilter("");
            setPage(1);
          }}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            scope === "platform"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Platform Users (Main App)
        </button>
        <button
          onClick={() => {
            setScope("staff");
            setRoleFilter("");
            setPage(1);
          }}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            scope === "staff"
              ? "bg-slate-900 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Internal Admin Staff
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, store name, email, phone, or WhatsApp ID..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-emerald-500"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Roles</option>
          <option value="VENDOR">VENDOR</option>
          <option value="DROPSHIPPER">DROPSHIPPER</option>
          <option value="HYBRID">HYBRID</option>
          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
          <option value="FINANCE_OFFICER">FINANCE_OFFICER</option>
        </select>
        <select
          value={waFilter}
          onChange={(e) => {
            setWaFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All WhatsApp</option>
          <option value="CONNECTED">CONNECTED</option>
          <option value="PENDING_SETUP">PENDING_SETUP</option>
          <option value="TOKEN_EXPIRED">TOKEN_EXPIRED</option>
          <option value="DISCONNECTED">DISCONNECTED</option>
        </select>
        <select
          value={trustFilter}
          onChange={(e) => {
            setTrustFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Trust Tiers</option>
          <option value="0">Level 0 (New)</option>
          <option value="1">Level 1 (Pickup)</option>
          <option value="2">Level 2 (Instant Split)</option>
        </select>
      </div>

      {/* Master Users Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Identity &amp; Role</th>
                <th className="px-4 py-3.5">Login Telemetry</th>
                <th className="px-4 py-3.5">Subscription</th>
                <th className="px-4 py-3.5">Trust &amp; KYC</th>
                <th className="px-4 py-3.5">WhatsApp</th>
                <th className="px-4 py-3.5 text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    Loading user directory...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const initials = (u.businessName || u.fullName)
                    .split(" ")
                    .slice(0, 2)
                    .map((s) => s[0])
                    .join("")
                    .toUpperCase();
                  const trust = TRUST_LABELS[u.trustLevel] ?? TRUST_LABELS[0];
                  const isStaff =
                    u.role === "SUPER_ADMIN" ||
                    u.role === "SUPPORT_AGENT" ||
                    u.role === "FINANCE_OFFICER";

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="flex items-start gap-2.5 group"
                        >
                          <div className="h-8 w-8 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-emerald-700 text-sm">
                              {u.businessName || u.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {u.email} · <span className="font-mono">{u.phone}</span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="rounded bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                {u.role}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                  u.isActive
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                }`}
                              >
                                {u.isActive ? "Active" : "Suspended"}
                              </span>
                            </div>
                          </div>
                        </Link>
                      </td>

                      <td className="px-4 py-3.5 text-slate-600 tabular-nums">
                        <div className="font-semibold text-slate-800">
                          {u.loginCount} logins ·{" "}
                          <span className="text-emerald-700 font-normal">Encrypted</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.lastLoginAt
                            ? new Date(u.lastLoginAt).toLocaleString()
                            : "Never logged in"}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          IP: {u.lastLoginIp ?? "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {u.subscriptionTier
                            ? TIER_LABELS[u.subscriptionTier] ?? u.subscriptionTier
                            : "Free / Unsubscribed"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.subscriptionPaidNgn > 0
                            ? `₦${u.subscriptionPaidNgn.toLocaleString()}`
                            : "—"}{" "}
                          · {u.subscriptionStatus}
                        </div>
                        {u.subscriptionRenewsAt && (
                          <div className="text-[10px] text-slate-400">
                            Renews {new Date(u.subscriptionRenewsAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 space-y-1">
                        <div>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${trust.style}`}
                          >
                            {trust.label}
                          </span>
                        </div>
                        <KycPill status={u.kycStatus} />
                      </td>

                      <td className="px-4 py-3.5">
                        <WhatsAppPill status={u.whatsappStatus} />
                        {u.whatsappPhoneId && (
                          <div className="text-[10px] font-mono text-slate-400 mt-1">
                            ID: {u.whatsappPhoneId}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={`/admin/users/${u.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-white transition"
                          >
                            360°
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                          <ActionMenu
                            items={[
                              {
                                label: "View 360° Profile & History",
                                icon: Eye,
                                onClick: () => router.push(`/admin/users/${u.id}`),
                              },
                              ...(canImpersonate && !isStaff
                                ? [
                                    {
                                      label: "Login As User (Support)",
                                      icon: UserCheck,
                                      onClick: () => {
                                        setImpTarget(u);
                                        setImpReason("");
                                        setImpError(null);
                                      },
                                    } as ActionMenuItem,
                                  ]
                                : []),
                              ...(isSuperAdmin
                                ? ([
                                    ...(!isStaff
                                      ? [
                                          {
                                            label: "Take Full Business Control",
                                            icon: ShieldAlert,
                                            warning: true,
                                            onClick: () =>
                                              quickAction(u, "TOGGLE_CONSERVATORSHIP"),
                                          },
                                        ]
                                      : []),
                                    {
                                      label: "Force Password Reset",
                                      icon: KeyRound,
                                      dividerBefore: true,
                                      onClick: () => quickAction(u, "RESET_PASSWORD"),
                                    },
                                    {
                                      label: u.isActive
                                        ? "Suspend Account"
                                        : "Reactivate Account",
                                      icon: u.isActive ? Ban : CheckCircle2,
                                      warning: u.isActive,
                                      onClick: () =>
                                        quickAction(
                                          u,
                                          u.isActive ? "SUSPEND" : "REACTIVATE"
                                        ),
                                    },
                                    {
                                      label: "Permanent Ban & Blacklist",
                                      icon: Ban,
                                      danger: true,
                                      dividerBefore: true,
                                      onClick: () => quickAction(u, "BAN"),
                                    },
                                    {
                                      label: "Delete / Anonymize Account",
                                      icon: Trash2,
                                      danger: true,
                                      onClick: () => quickAction(u, "DELETE_ACCOUNT"),
                                    },
                                  ] as ActionMenuItem[])
                                : []),
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount}{" "}
            users)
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

      {/* Impersonation Reason Modal */}
      {impTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Enter Support Mode — {impTarget.businessName || impTarget.fullName}
              </h3>
              <button
                onClick={() => setImpTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Provide a brief support reason. This session expires in 30 minutes and is
              permanently recorded in the Admin Audit Log.
            </p>
            {impError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {impError}
              </div>
            )}
            <form onSubmit={submitImpersonation} className="space-y-3">
              <input
                type="text"
                required
                minLength={4}
                autoFocus
                value={impReason}
                onChange={(e) => setImpReason(e.target.value)}
                placeholder="e.g., Fixing broken product price or WhatsApp webhook"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImpTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Start 30m Impersonation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Provision User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">
                Provision User or Staff Account
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {createError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Business Name
                </label>
                <input
                  type="text"
                  value={newBusinessName}
                  onChange={(e) => setNewBusinessName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  WhatsApp / Login Phone
                </label>
                <input
                  type="text"
                  required
                  placeholder="+23480..."
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Platform Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="VENDOR">VENDOR</option>
                  <option value="DROPSHIPPER">DROPSHIPPER</option>
                  <option value="HYBRID">HYBRID</option>
                  <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
                  <option value="FINANCE_OFFICER">FINANCE_OFFICER</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function WhatsAppPill({
  status,
}: {
  status: "CONNECTED" | "TOKEN_EXPIRED" | "DISCONNECTED" | "PENDING_SETUP";
}) {
  const map = {
    CONNECTED: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
    PENDING_SETUP: "bg-amber-50 text-amber-700 border-amber-200/70",
    TOKEN_EXPIRED: "bg-rose-50 text-rose-700 border-rose-200/70",
    DISCONNECTED: "bg-slate-100 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${map[status]}`}
    >
      <Wifi className="h-3 w-3" />
      {status}
    </span>
  );
}

function KycPill({ status }: { status: string }) {
  const isVerified = status === "VERIFIED";
  const isPending = status === "PENDING_REVIEW";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
        isVerified
          ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
          : isPending
          ? "bg-amber-50 text-amber-700 border-amber-200/70"
          : "bg-slate-100 text-slate-600 border-slate-200"
      }`}
    >
      {isVerified ? <ShieldCheck className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      KYC: {status}
    </span>
  );
}
