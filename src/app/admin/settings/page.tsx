"use client";

import { FormEvent, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Settings,
  Shield,
  Save,
  Search,
  AlertTriangle,
  Users,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Copy,
  Check,
  CheckCircle2,
} from "lucide-react";

interface PlatformSettings {
  ngnUsdtRate: number;
  fxBufferPercent: number;
  platformFeeBps: number;
  resellerTierUsd: number;
  standardTierUsd: number;
  growthTierUsd: number;
  proConciergeTierUsd: number;
  maintenanceMode: boolean;
  pausePayouts?: boolean;
  pauseNewSignups?: boolean;
  pauseWhatsappBot?: boolean;
  makerCheckerThresholdKobo?: string | number;
  makerCheckerThresholdNaira?: number;
}

interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  reason: string | null;
  orderId: string | null;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
  admin: { email: string; fullName: string; role: string };
  targetUser: { id: string; email: string; fullName: string; businessName: string | null } | null;
}

export default function PlatformSettingsAndAuditPage() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [adminRole, setAdminRole] = useState("SUPER_ADMIN");
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [settingUp2fa, setSettingUp2fa] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(true);

  const loadSettings = useCallback(async () => {
    const res = await fetch("/api/admin/settings");
    if (res.ok) {
      const data = await res.json();
      setSettings({
        ...data.settings,
        makerCheckerThresholdNaira: data.settings?.makerCheckerThresholdKobo
          ? Math.round(Number(data.settings.makerCheckerThresholdKobo) / 100)
          : 50000,
      });
      setStaff(data.staff ?? []);
      setAdminRole(data.currentAdminRole ?? "SUPER_ADMIN");
      setTwoFactorEnabled(Boolean(data.currentUserTwoFactorEnabled));
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "20");
      if (actionFilter) params.set("action", actionFilter);
      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs ?? []);
        setTotalPages(data.pagination?.totalPages ?? 1);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, [actionFilter, page]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    const t = setTimeout(() => loadLogs(), 200);
    return () => clearTimeout(t);
  }, [loadLogs]);

  const isSuperAdmin = adminRole === "SUPER_ADMIN";

  async function start2faSetup() {
    setSettingUp2fa(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/2fa/setup", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Failed to start 2FA setup" });
        return;
      }
      setQrDataUrl(data.qrDataUrl);
      setManualSecret(data.manualSecret);
    } finally {
      setSettingUp2fa(false);
    }
  }

  async function confirm2faSetup(e: FormEvent) {
    e.preventDefault();
    setSettingUp2fa(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Invalid 6-digit code" });
        return;
      }
      setTwoFactorEnabled(true);
      setQrDataUrl(null);
      setManualSecret(null);
      setTotpCode("");
      setNotice({
        type: "ok",
        text: "Two-Factor Authentication is now linked and active on your account!",
      });
      loadSettings();
      loadLogs();
    } finally {
      setSettingUp2fa(false);
    }
  }

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Failed to save settings" });
      } else {
        setNotice({
          type: "ok",
          text: "Platform settings saved and logged to the immutable audit trail.",
        });
        loadLogs();
      }
    } finally {
      setSaving(false);
    }
  }

  async function updateStaffRole(userId: string, role: string) {
    setNotice(null);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_STAFF_ROLE", userId, role }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: data.error ?? "Failed to update role" });
    } else {
      setNotice({ type: "ok", text: `Updated staff role to ${role}.` });
      loadSettings();
      loadLogs();
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Platform Settings &amp; Immutable Audit Log
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Dynamic FX buffers, split fee rates, subscription pricing, maintenance mode, staff RBAC, and permanent tamper-proof security log.
        </p>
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

      {/* My Two-Factor Authentication (TOTP 2FA) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                My Two-Factor Authentication (Google Authenticator / Authy)
              </h2>
              <p className="text-xs text-slate-500">
                {twoFactorEnabled
                  ? "2FA is active. Future logins will require your 6-digit authenticator code."
                  : "Link your authenticator app from here. Once enabled, future logins will require a 6-digit code."}
              </p>
            </div>
          </div>
          {twoFactorEnabled ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              2FA Active
            </span>
          ) : !qrDataUrl ? (
            <button
              type="button"
              onClick={start2faSetup}
              disabled={settingUp2fa}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
              {settingUp2fa ? "Generating QR..." : "Link Authenticator App"}
            </button>
          ) : null}
        </div>

        {qrDataUrl && !twoFactorEnabled && (
          <form
            onSubmit={confirm2faSetup}
            className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex flex-col md:flex-row items-center gap-6"
          >
            <div className="rounded-2xl bg-white p-3 border border-slate-200 shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="TOTP 2FA QR Code" className="w-40 h-40" />
            </div>
            <div className="flex-1 space-y-3 w-full">
              <div className="text-xs text-slate-600">
                1. Open <strong>Google Authenticator</strong> or <strong>Authy</strong> and
                scan the QR code (or copy the manual setup key below).
              </div>
              {manualSecret && (
                <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-800 truncate">
                    {manualSecret}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(manualSecret);
                      setCopiedSecret(true);
                      setTimeout(() => setCopiedSecret(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 cursor-pointer shrink-0"
                  >
                    {copiedSecret ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Key
                      </>
                    )}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit code"
                  className="w-48 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900"
                />
                <button
                  type="submit"
                  disabled={settingUp2fa || totpCode.length !== 6}
                  className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  {settingUp2fa ? "Verifying..." : "Verify & Activate 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrDataUrl(null);
                    setManualSecret(null);
                    setTotpCode("");
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Dynamic Platform Controls */}
      {settings && (
        <form
          onSubmit={saveSettings}
          className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Dynamic Platform Controls {!isSuperAdmin && "(Read-Only — Super Admin Only)"}
              </h2>
            </div>
            {isSuperAdmin && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Controls"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                Base NGN / USDT Rate (₦)
              </label>
              <input
                type="number"
                step="0.5"
                disabled={!isSuperAdmin}
                value={settings.ngnUsdtRate}
                onChange={(e) =>
                  setSettings({ ...settings, ngnUsdtRate: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                FX Rate Buffer (%)
              </label>
              <input
                type="number"
                step="0.1"
                disabled={!isSuperAdmin}
                value={settings.fxBufferPercent}
                onChange={(e) =>
                  setSettings({ ...settings, fxBufferPercent: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                Platform Split Fee (bps · 150 = 1.5%)
              </label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={settings.platformFeeBps}
                onChange={(e) =>
                  setSettings({ ...settings, platformFeeBps: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                Maintenance Mode
              </label>
              <button
                type="button"
                disabled={!isSuperAdmin}
                onClick={() =>
                  setSettings({ ...settings, maintenanceMode: !settings.maintenanceMode })
                }
                className={`w-full rounded-xl border px-3 py-2 font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  settings.maintenanceMode
                    ? "bg-rose-600 text-white border-rose-700"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {settings.maintenanceMode ? "MAINTENANCE ON" : "Live (Normal)"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs pt-2 border-t border-slate-100">
            <div>
              <label className="block text-slate-500 mb-1">Reseller Tier ($ USDT)</label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={settings.resellerTierUsd}
                onChange={(e) =>
                  setSettings({ ...settings, resellerTierUsd: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Standard Vendor ($ USDT)</label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={settings.standardTierUsd}
                onChange={(e) =>
                  setSettings({ ...settings, standardTierUsd: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Growth Vendor ($ USDT)</label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={settings.growthTierUsd}
                onChange={(e) =>
                  setSettings({ ...settings, growthTierUsd: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Pro Concierge ($ USDT)</label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={settings.proConciergeTierUsd}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    proConciergeTierUsd: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* Operational Kill-Switches & Maker-Checker Threshold */}
          <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Operational Kill-Switches &amp; Dual-Approval Threshold
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <span className="font-semibold text-slate-700">Pause All Payouts</span>
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={Boolean(settings.pausePayouts)}
                  onChange={(e) =>
                    setSettings({ ...settings, pausePayouts: e.target.checked })
                  }
                  className="h-4 w-4 accent-rose-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <span className="font-semibold text-slate-700">Pause New Signups</span>
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={Boolean(settings.pauseNewSignups)}
                  onChange={(e) =>
                    setSettings({ ...settings, pauseNewSignups: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <span className="font-semibold text-slate-700">Pause WhatsApp Bot</span>
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={Boolean(settings.pauseWhatsappBot)}
                  onChange={(e) =>
                    setSettings({ ...settings, pauseWhatsappBot: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-600"
                />
              </label>
              <div>
                <label className="block text-slate-500 mb-1">
                  Maker-Checker Threshold (₦)
                </label>
                <input
                  type="number"
                  disabled={!isSuperAdmin}
                  value={settings.makerCheckerThresholdNaira ?? 50000}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      makerCheckerThresholdNaira: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Internal Staff & 2FA Compliance */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Internal Staff Roles &amp; Mandatory 2FA Status
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3">Staff Member</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">TOTP 2FA</th>
                <th className="px-5 py-3">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-slate-900">{m.fullName}</div>
                    <div className="text-slate-500">{m.email}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    {isSuperAdmin ? (
                      <select
                        value={m.role}
                        onChange={(e) => updateStaffRole(m.id, e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                        <option value="SUPPORT_AGENT">SUPPORT_AGENT</option>
                        <option value="FINANCE_OFFICER">FINANCE_OFFICER</option>
                      </select>
                    ) : (
                      <span className="font-semibold text-indigo-700">{m.role}</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        m.twoFactorEnabled
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {m.twoFactorEnabled ? "2FA Active" : "Pending First Login"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">
                    {m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString() : "Never"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Immutable Security Audit Log */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Permanent Security Audit Log (Read-Only)
            </h2>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by action..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Staff Actor</th>
                <th className="px-4 py-3">Target / Reason</th>
                <th className="px-4 py-3">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingLogs ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    Loading audit log...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {log.admin.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {log.admin.email} ({log.admin.role})
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      {log.targetUser && (
                        <Link
                          href={`/admin/users/${log.targetUser.id}`}
                          className="font-medium text-indigo-700 hover:underline block"
                        >
                          {log.targetUser.businessName || log.targetUser.fullName}
                        </Link>
                      )}
                      {log.reason && (
                        <div className="text-slate-700 truncate">{log.reason}</div>
                      )}
                      {log.orderId && (
                        <div className="font-mono text-[10px] text-slate-400">
                          Order: {log.orderId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {log.ipAddress ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
