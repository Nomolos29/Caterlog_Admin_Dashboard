"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Database, Trash2, Clock, RefreshCw, Sparkles, Eye } from "lucide-react";
import { ActionMenu } from "@/components/ActionMenu";
import { useDialog } from "@/components/DialogProvider";

interface DormantAccount {
  id: string;
  vendorId: string | null;
  fullName: string;
  email: string;
  businessName: string | null;
  accountStatus: string;
  lastSeenAt: string;
  inactiveDays: number;
  orderCount: number;
  productCount: number;
  eligibleForHardPurge: boolean;
  storePaused: boolean;
}

export default function LifecycleAndStoragePage() {
  const dialog = useDialog();
  const [days, setDays] = useState(90);
  const [storage, setStorage] = useState({
    chatMessages: 0,
    webhookLogs: 0,
    vendorSessions: 0,
    otpVerifications: 0,
    commerceEvents: 0,
  });
  const [accounts, setAccounts] = useState<DormantAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/lifecycle?days=${days}`);
      if (res.ok) {
        const data = await res.json();
        setStorage(data.storage);
        setAccounts(data.dormantAccounts ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  async function runMaintenance(action: "MARK_DORMANT_AND_WARN" | "PRUNE_STORAGE") {
    const ok = await dialog.confirm({
      title:
        action === "PRUNE_STORAGE"
          ? "Prune Stale Database Logs?"
          : `Sweep Dormant Accounts (> ${days} Days)?`,
      description:
        action === "PRUNE_STORAGE"
          ? "Permanently deletes expired OTPs, 30d+ expired sessions, 90d+ processed webhooks, and 180d+ chat logs to reclaim Postgres space."
          : `Marks all accounts inactive for more than ${days} days as DORMANT, pauses their stores, and sends a reactivation notification.`,
      confirmLabel: action === "PRUNE_STORAGE" ? "Prune Logs Now" : "Run Dormant Sweep",
      tone: action === "PRUNE_STORAGE" ? "warning" : "default",
    });
    if (!ok) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/lifecycle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, days }),
      });
      const data = await res.json();
      setNotice(data.message || data.error);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount(id: string, name: string) {
    const ok = await dialog.confirm({
      title: `Delete / Anonymize ${name}?`,
      description:
        "Zero-transaction accounts are hard-deleted immediately. Accounts with order/payout history are soft-deleted and PII-anonymized.",
      confirmLabel: "Proceed",
      tone: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/admin/users/${id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "DELETE_ACCOUNT",
        reason: `Dormant cleanup (> ${days} days inactive)`,
      }),
    });
    const data = await res.json();
    setNotice(data.message || data.error);
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <Database className="h-6 w-6 text-slate-700" />
            Dormant Accounts &amp; Database Space Manager
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Monitor high-growth log tables, archive dormant stores, and safely purge zero-transaction shell accounts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value={60}>Inactive &gt; 60 Days</option>
            <option value={90}>Inactive &gt; 90 Days</option>
            <option value={180}>Inactive &gt; 180 Days</option>
          </select>
          <button
            disabled={busy}
            onClick={() => runMaintenance("MARK_DORMANT_AND_WARN")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Clock className="h-3.5 w-3.5" /> Sweep Dormant
          </button>
          <button
            disabled={busy}
            onClick={() => runMaintenance("PRUNE_STORAGE")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> Prune Stale Logs
          </button>
          <button
            onClick={load}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* High-Volume Table Footprint */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Chat Messages", val: storage.chatMessages },
          { label: "Webhook Logs", val: storage.webhookLogs },
          { label: "Auth Sessions", val: storage.vendorSessions },
          { label: "OTP Rows", val: storage.otpVerifications },
          { label: "Commerce Events", val: storage.commerceEvents },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs"
          >
            <div className="text-[11px] font-semibold text-slate-500">{item.label}</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {item.val.toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800">
          {notice}
        </div>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-800">
          Dormant Accounts (&gt; {days} days inactive): {accounts.length}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">User &amp; Store</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Inactive Duration</th>
                <th className="px-4 py-3">Orders / Products</th>
                <th className="px-4 py-3">Deletion Safety</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Scanning dormant accounts...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No accounts have been inactive for more than {days} days.
                  </td>
                </tr>
              ) : (
                accounts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/users/${a.id}`}
                        className="font-bold text-slate-900 hover:text-emerald-700"
                      >
                        {a.businessName || a.fullName}
                      </Link>
                      <div className="text-[11px] text-slate-500">{a.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {a.accountStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {a.inactiveDays} days
                    </td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums">
                      {a.orderCount} orders · {a.productCount} products
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          a.eligibleForHardPurge
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {a.eligibleForHardPurge
                          ? "SAFE HARD-DELETE"
                          : "ANONYMIZE ONLY (HAS LEDGER)"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ActionMenu
                        items={[
                          {
                            label: "Inspect 360° Profile",
                            icon: Eye,
                            onClick: () => {
                              window.location.href = `/admin/users/${a.id}`;
                            },
                          },
                          {
                            label: a.eligibleForHardPurge
                              ? "Hard-Delete Shell Account"
                              : "Soft-Delete & Anonymize",
                            icon: Trash2,
                            danger: true,
                            dividerBefore: true,
                            onClick: () =>
                              deleteAccount(a.id, a.businessName || a.fullName),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
