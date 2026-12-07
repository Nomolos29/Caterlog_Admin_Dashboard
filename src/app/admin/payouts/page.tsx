"use client";

import { useEffect, useState, useCallback } from "react";
import { Landmark, Download, RefreshCw } from "lucide-react";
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

export default function PayoutsLedgerPage() {
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    totalAmountNaira: 0,
    totalFeesNaira: 0,
    totalNetNaira: 0,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const loadPayouts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/payouts?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setPayouts(data.payouts ?? []);
        setSummary(data.summary ?? summary);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadPayouts();
  }, [loadPayouts]);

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
            Track every bank withdrawal, Monnify settlement fee, OTP verification, and net payout across merchants.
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

      <div className="flex items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Payout States</option>
          <option value="DISPATCHED">DISPATCHED</option>
          <option value="SETTLED">SETTLED</option>
          <option value="PENDING">PENDING</option>
          <option value="FAILED">FAILED</option>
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
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    Loading payouts ledger...
                  </td>
                </tr>
              ) : payouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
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
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {p.status}
                      </span>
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

function CardStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">{value}</div>
    </div>
  );
}
