"use client";

import { useEffect, useState, useCallback } from "react";
import { Landmark, Download, RefreshCw, Search, RotateCcw, PauseCircle, CheckCircle2, XCircle } from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface PayoutRow {
  id: string;
  reference: string;
  amountNaira: number;
  feeNaira: number;
  netAmountNaira: number;
  bankName: string;
  accountNumber: string;
  accountName: string | null;
  status: string;
  verifiedByOtp: boolean;
  createdAt: string;
  settledAt: string | null;
  Vendor: {
    id: string;
    businessName: string;
    slug: string;
    monnifySubAccountCode: string | null;
  };
}

function statusBadge(status: string) {
  const s = status.toUpperCase();
  if (s === "FAILED" || s === "CANCELLED") {
    return "bg-rose-50 border-rose-200 text-rose-700";
  }
  if (s === "ON_HOLD" || s === "PENDING" || s === "PENDING_GATEWAY") {
    return "bg-amber-50 border-amber-200 text-amber-800";
  }
  return "bg-emerald-50 border-emerald-200 text-emerald-700";
}

export default function PayoutsLedgerPage() {
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    totalAmountNaira: 0,
    totalFeesNaira: 0,
    totalNetNaira: 0,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadPayouts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "30" });
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());
      const res = await fetch(`/api/admin/payouts?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setPayouts(data.payouts ?? []);
        if (data.summary) setSummary(data.summary);
        setTotalPages(data.pagination?.totalPages ?? 1);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page]);

  useEffect(() => {
    loadPayouts();
  }, [loadPayouts]);

  async function runAction(payoutId: string, action: string) {
    const reason = window.prompt(`Audit reason for ${action}:`);
    if (reason === null) return;
    setBusyId(payoutId);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payoutId, action, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data.error || "Action failed" });
      } else {
        setNotice({ type: "ok", text: data.message || `Payout updated to ${data.status}.` });
        await loadPayouts();
      }
    } finally {
      setBusyId(null);
    }
  }

  function exportCsv() {
    downloadCsv(
      `caterlog-payouts-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Reference",
        "Vendor",
        "Bank",
        "Account Number",
        "Account Name",
        "Gross (NGN)",
        "Fee (NGN)",
        "Net (NGN)",
        "Status",
        "Created At",
      ],
      payouts.map((p) => [
        p.reference,
        p.Vendor.businessName,
        p.bankName,
        p.accountNumber,
        p.accountName ?? "",
        p.amountNaira,
        p.feeNaira,
        p.netAmountNaira,
        p.status,
        p.createdAt,
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Vendor Payouts &amp; Withdrawals Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track, retry, hold, or settle bank withdrawals via Monnify with full audit trails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadPayouts}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={exportCsv}
            disabled={payouts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <CardStat label="Total Withdrawals" value={summary.totalCount} />
        <CardStat
          label="Gross Disbursed"
          value={`₦${summary.totalAmountNaira.toLocaleString()}`}
        />
        <CardStat
          label="Transfer Fees"
          value={`₦${summary.totalFeesNaira.toLocaleString()}`}
        />
        <CardStat
          label="Net Settled to Banks"
          value={`₦${summary.totalNetNaira.toLocaleString()}`}
        />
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

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search reference, vendor, account number..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-800"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Payout States</option>
          <option value="DISPATCHED">DISPATCHED</option>
          <option value="SETTLED">SETTLED</option>
          <option value="PENDING">PENDING</option>
          <option value="PENDING_GATEWAY">PENDING_GATEWAY</option>
          <option value="ON_HOLD">ON_HOLD</option>
          <option value="FAILED">FAILED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Reference &amp; Date</th>
                <th className="px-4 py-3.5">Vendor</th>
                <th className="px-4 py-3.5">Destination Bank</th>
                <th className="px-4 py-3.5">Gross / Net</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    Loading payouts ledger...
                  </td>
                </tr>
              ) : payouts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    <Landmark className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                    No withdrawal records found.
                  </td>
                </tr>
              ) : (
                payouts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-semibold text-slate-900">
                        {p.reference}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(p.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {p.Vendor.businessName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {p.Vendor.monnifySubAccountCode ?? "No sub-account"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-800">{p.bankName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {p.accountNumber} · {p.accountName ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      <div className="font-bold text-emerald-700">
                        ₦{p.netAmountNaira.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Gross ₦{p.amountNaira.toLocaleString()} · Fee ₦
                        {p.feeNaira.toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadge(
                          p.status
                        )}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.status !== "SETTLED" && p.status !== "CANCELLED" && (
                          <>
                            <button
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, "RETRY_PAYOUT")}
                              title="Retry Monnify Disbursement"
                              className="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 p-1.5 text-indigo-700 cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, "HOLD_PAYOUT")}
                              title="Place Payout On Hold"
                              className="rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 p-1.5 text-amber-700 cursor-pointer disabled:opacity-50"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                            </button>
                            <button
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, "MARK_SETTLED")}
                              title="Mark Manually Settled"
                              className="rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 p-1.5 text-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              disabled={busyId === p.id}
                              onClick={() => runAction(p.id, "CANCEL_PAYOUT")}
                              title="Cancel Payout"
                              className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1.5 text-rose-700 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CardStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">{value}</div>
    </div>
  );
}
