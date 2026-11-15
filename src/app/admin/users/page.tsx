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
} from "lucide-react";

interface UserRow {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  businessName: string | null;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt: string | null;
  loginCount: number;
  whatsappStatus: "CONNECTED" | "TOKEN_EXPIRED" | "DISCONNECTED" | "PENDING_SETUP";
  kycStatus: string;
  createdAt: string;
}

export default function AdminUsersTablePage() {
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [waFilter, setWaFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newBusinessName, setNewBusinessName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState("VENDOR");
  const [createError, setCreateError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (roleFilter) params.set("role", roleFilter);
      if (waFilter) params.set("whatsappStatus", waFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, waFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleImpersonate(userId: string) {
    const res = await fetch("/api/admin/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: userId,
        reason: "Super Admin support inspection",
      }),
    });
    if (res.ok) {
      router.push("/admin/impersonated");
      router.refresh();
    }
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
    loadUsers();
  }

  const activeCount = users.filter((u) => u.isActive).length;
  const waConnectedCount = users.filter((u) => u.whatsappStatus === "CONNECTED").length;
  const kycVerifiedCount = users.filter((u) => u.kycStatus === "VERIFIED").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users Directory (`Users` Table)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Master directory of all registered users. Click any user or &ldquo;Profile&rdquo; to open their single `User` profile &amp; verification record.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-medium text-slate-700 shadow-xs">
            Total: <strong className="text-slate-900">{users.length}</strong>
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-medium text-slate-700 shadow-xs">
            Active: <strong className="text-emerald-600">{activeCount}</strong>
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-medium text-slate-700 shadow-xs">
            WA Live: <strong className="text-sky-600">{waConnectedCount}</strong>
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-medium text-slate-700 shadow-xs">
            KYC Verified: <strong className="text-indigo-600">{kycVerifiedCount}</strong>
          </span>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Register User
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by business name, full name, email, or phone..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Roles</option>
          <option value="VENDOR">VENDOR</option>
          <option value="DROPSHIPPER">DROPSHIPPER</option>
          <option value="HYBRID">HYBRID</option>
          <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
        </select>
        <select
          value={waFilter}
          onChange={(e) => setWaFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs focus:outline-none focus:border-emerald-500"
        >
          <option value="">All WhatsApp States</option>
          <option value="CONNECTED">CONNECTED</option>
          <option value="PENDING_SETUP">PENDING_SETUP</option>
          <option value="TOKEN_EXPIRED">TOKEN_EXPIRED</option>
          <option value="DISCONNECTED">DISCONNECTED</option>
        </select>
      </div>

      {/* Master Users Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3.5">User / Business</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Account Status</th>
                <th className="px-5 py-3.5">WhatsApp</th>
                <th className="px-5 py-3.5">KYC Verification</th>
                <th className="px-5 py-3.5">Logins</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    No users match your search.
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

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50/80 transition group"
                    >
                      <td className="px-5 py-4">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="flex items-center gap-3"
                        >
                          <div className="h-9 w-9 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-emerald-700 transition">
                              {u.businessName || u.fullName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {u.email} · {u.phone}
                            </div>
                          </div>
                        </Link>
                      </td>

                      <td className="px-5 py-4">
                        <span className="inline-flex items-center rounded-lg bg-indigo-50 border border-indigo-100 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                          {u.role}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                            u.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                              : "bg-rose-50 text-rose-700 border border-rose-200/70"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.isActive ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          />
                          {u.isActive ? "Active" : "Suspended"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <WhatsAppPill status={u.whatsappStatus} />
                      </td>

                      <td className="px-5 py-4">
                        <KycPill status={u.kycStatus} />
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-600 tabular-nums">
                        <div className="font-semibold text-slate-900">{u.loginCount}</div>
                        <div className="text-[11px] text-slate-400">
                          {u.lastLoginAt
                            ? new Date(u.lastLoginAt).toLocaleDateString()
                            : "Never"}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleImpersonate(u.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition cursor-pointer"
                            title="Login as User"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Login As
                          </button>
                          <Link
                            href={`/admin/users/${u.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition"
                          >
                            Profile
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900">
                Register &amp; Sync New User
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
                  Create &amp; Sync to DB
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
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${map[status]}`}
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
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        isVerified
          ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
          : isPending
          ? "bg-amber-50 text-amber-700 border-amber-200/70"
          : "bg-slate-100 text-slate-600 border-slate-200"
      }`}
    >
      {isVerified ? (
        <ShieldCheck className="h-3 w-3" />
      ) : (
        <Clock className="h-3 w-3" />
      )}
      {status}
    </span>
  );
}
