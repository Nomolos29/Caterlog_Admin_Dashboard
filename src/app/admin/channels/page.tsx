"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Wifi,
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  Send,
} from "lucide-react";

interface ChannelRow {
  id: string;
  fullName: string;
  businessName: string | null;
  email: string;
  phone: string;
  role: string;
  whatsappNumber: string | null;
  whatsappPhoneId: string | null;
  wabaId: string | null;
  whatsappStatus: "CONNECTED" | "PENDING_SETUP" | "TOKEN_EXPIRED" | "DISCONNECTED";
  lastWebhookAt: string | null;
  whatsappMonthlyQuotaUsed: number;
  instagramHandle: string | null;
  instagramConnected: boolean;
  facebookConnected: boolean;
  telegramConnected: boolean;
  autoFlyerStatus: string;
  autoFlyerLastRunAt: string | null;
  autoFlyerLastError: string | null;
}

interface ChannelSummary {
  total: number;
  connected: number;
  pendingSetup: number;
  broken: number;
  igConnected: number;
  fbConnected: number;
  tgConnected: number;
  flyerErrors: number;
}

export default function SocialAndBotHealthPage() {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [summary, setSummary] = useState<ChannelSummary | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [pingingId, setPingingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/channels?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setChannels(data.channels ?? []);
        setSummary(data.summary ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => loadChannels(), 200);
    return () => clearTimeout(t);
  }, [loadChannels]);

  async function handleTestPing(row: ChannelRow) {
    setPingingId(row.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${row.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_WHATSAPP" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: data.error ?? "Ping failed" });
      } else {
        setNotice({
          type: data.pingStatus === "CONNECTED" ? "ok" : "err",
          text: `${row.businessName || row.fullName}: ${data.pingStatus} — ${data.detail}`,
        });
        loadChannels();
      }
    } finally {
      setPingingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Social Media &amp; Bot Connection Health
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live API telemetry for WhatsApp Cloud API, Meta 1,000 free monthly conversations, Instagram/Facebook/Telegram bots, and 9:16 Auto-Flyer jobs.
          </p>
        </div>
        <button
          onClick={loadChannels}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Telemetry
        </button>
      </div>

      {/* Summary Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="WhatsApp Connected"
          value={summary?.connected ?? 0}
          sub={`${summary?.pendingSetup ?? 0} pending setup`}
          icon={CheckCircle2}
          tone="emerald"
        />
        <SummaryCard
          label="Broken / Token Expired"
          value={summary?.broken ?? 0}
          sub="Needs immediate support outreach"
          icon={AlertTriangle}
          tone="rose"
        />
        <SummaryCard
          label="IG / FB / Telegram Linked"
          value={`${summary?.igConnected ?? 0} / ${summary?.fbConnected ?? 0} / ${summary?.tgConnected ?? 0}`}
          sub="Multi-channel social commerce"
          icon={Send}
          tone="indigo"
        />
        <SummaryCard
          label="Auto-Flyer Scheduler Errors"
          value={summary?.flyerErrors ?? 0}
          sub="9:16 Best-Seller & New Arrival jobs"
          icon={Sparkles}
          tone="amber"
        />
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
        <div className="relative flex-1 min-w-[260px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search store, WhatsApp phone, Phone Number ID, or WABA ID..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-xs"
        >
          <option value="">All Health States</option>
          <option value="CONNECTED">Green — Connected</option>
          <option value="PENDING_SETUP">Yellow — Pending Setup</option>
          <option value="TOKEN_EXPIRED">Red — Token Expired</option>
          <option value="DISCONNECTED">Red — Disconnected</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Merchant / Bot</th>
                <th className="px-4 py-3.5">WhatsApp Cloud API</th>
                <th className="px-4 py-3.5">Free Quota (1,000/mo)</th>
                <th className="px-4 py-3.5">IG · FB · Telegram</th>
                <th className="px-4 py-3.5">9:16 Auto-Flyer</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    Loading channel health...
                  </td>
                </tr>
              ) : channels.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    No merchant channels found.
                  </td>
                </tr>
              ) : (
                channels.map((c) => {
                  const quotaPct = Math.min(
                    100,
                    Math.round((c.whatsappMonthlyQuotaUsed / 1000) * 100)
                  );
                  const healthStyle =
                    c.whatsappStatus === "CONNECTED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : c.whatsappStatus === "PENDING_SETUP"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-rose-50 text-rose-700 border-rose-200";

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3.5 align-top">
                        <Link
                          href={`/admin/users/${c.id}`}
                          className="font-semibold text-slate-900 hover:text-emerald-700 text-sm"
                        >
                          {c.businessName || c.fullName}
                        </Link>
                        <div className="text-[11px] text-slate-500">{c.email}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Last activity:{" "}
                          {c.lastWebhookAt
                            ? new Date(c.lastWebhookAt).toLocaleString()
                            : "No activity yet"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${healthStyle}`}
                        >
                          <Wifi className="h-3 w-3" />
                          {c.whatsappStatus}
                        </span>
                        <div className="font-mono text-[11px] text-slate-700">
                          {c.whatsappNumber ?? c.phone}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          Phone ID: {c.whatsappPhoneId ?? "—"}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          WABA: {c.wabaId ?? "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top w-40">
                        <div className="flex justify-between text-[11px] mb-1 tabular-nums">
                          <span className="font-semibold text-slate-800">
                            {c.whatsappMonthlyQuotaUsed} / 1,000
                          </span>
                          <span className="text-slate-400">{quotaPct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            style={{ width: `${quotaPct}%` }}
                            className={`h-full rounded-full ${
                              quotaPct > 85 ? "bg-rose-500" : "bg-emerald-500"
                            }`}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top space-y-1">
                        <div className="flex flex-wrap gap-1">
                          <ChannelDot label="IG" active={c.instagramConnected} />
                          <ChannelDot label="FB" active={c.facebookConnected} />
                          <ChannelDot label="TG" active={c.telegramConnected} />
                        </div>
                        {c.instagramHandle && (
                          <div className="text-[11px] text-slate-500">
                            @{c.instagramHandle.replace(/^@/, "")}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            c.autoFlyerStatus === "OK"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : c.autoFlyerStatus === "ERROR"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {c.autoFlyerStatus}
                        </span>
                        {c.autoFlyerLastError && (
                          <div className="text-[10px] text-rose-600 mt-1 max-w-[180px] truncate">
                            {c.autoFlyerLastError}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-right">
                        <button
                          onClick={() => handleTestPing(c)}
                          disabled={pingingId === c.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <Wifi className="h-3 w-3" />
                          {pingingId === c.id ? "Pinging..." : "Test Ping"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: "emerald" | "rose" | "indigo" | "amber";
}) {
  const map = {
    emerald: "bg-emerald-50 text-emerald-600 border-emerald-100",
    rose: "bg-rose-50 text-rose-600 border-rose-100",
    indigo: "bg-indigo-50 text-indigo-600 border-indigo-100",
    amber: "bg-amber-50 text-amber-600 border-amber-100",
  };
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <div className={`h-8 w-8 rounded-xl border flex items-center justify-center ${map[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="text-xl font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}

function ChannelDot({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
        active
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-slate-50 text-slate-400 border-slate-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-300"}`}
      />
      {label}
    </span>
  );
}
