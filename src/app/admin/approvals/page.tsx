"use client";

import { useEffect, useState } from "react";
import { CheckSquare, CheckCircle2, XCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { useDialog } from "@/components/DialogProvider";

interface ApprovalItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  amountNaira: number | null;
  reason: string;
  status: string;
  reviewNotes: string | null;
  createdAt: string;
  requestedBy: { id: string; fullName: string; email: string; role: string } | null;
  reviewedBy: { id: string; fullName: string; email: string; role: string } | null;
}

export default function ApprovalsPage() {
  const dialog = useDialog();
  const [requests, setRequests] = useState<ApprovalItem[]>([]);
  const [summary, setSummary] = useState({ pending: 0, approved: 0, rejected: 0 });
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function load() {
    setLoading(true);
    try {
      const url = statusFilter
        ? `/api/admin/approvals?status=${encodeURIComponent(statusFilter)}`
        : "/api/admin/approvals";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setRequests(data.requests ?? []);
        setSummary(data.summary ?? { pending: 0, approved: 0, rejected: 0 });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function decide(requestId: string, decision: "APPROVE" | "REJECT") {
    const notes = await dialog.prompt({
      title: decision === "APPROVE" ? "Approve & Execute Request" : "Reject Request",
      description:
        decision === "APPROVE"
          ? "Approving will immediately execute this high-value action under Maker-Checker sign-off."
          : "Provide a brief reason for rejecting this request.",
      inputLabel: "Reviewer Notes (Optional)",
      placeholder: "e.g., Verified Monnify receipt and dispute evidence",
      inputType: "textarea",
      confirmLabel: decision === "APPROVE" ? "Approve & Execute" : "Reject Request",
      tone: decision === "REJECT" ? "danger" : "default",
    });
    if (notes === null) return;
    setBusyId(requestId);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, decision, reviewNotes: notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Failed to process approval" });
      } else {
        setMessage({
          type: "ok",
          text: `Request ${decision === "APPROVE" ? "approved & executed" : "rejected"} (${data.status}).`,
        });
        await load();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <CheckSquare className="h-6 w-6 text-rose-600" />
            Maker-Checker Approvals Queue
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dual-approval gate for high-value escrow releases and refunds exceeding the configured threshold.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {["PENDING", "EXECUTED", "REJECTED", ""].map((st) => (
            <button
              key={st || "ALL"}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {st || "All"}
            </button>
          ))}
          <button
            onClick={load}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Pending Sign-Off</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{summary.pending}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Approved / Executed</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.approved}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Rejected</div>
          <div className="text-2xl font-extrabold text-slate-700 mt-1">{summary.rejected}</div>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {message.text}
        </div>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading approvals...</div>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No approval requests match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Action & Entity</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Requested By</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{r.action}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.entityType} · {r.entityId.slice(0, 8)}...
                      </div>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900 tabular-nums">
                      {r.amountNaira !== null
                        ? `₦${r.amountNaira.toLocaleString()}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {r.requestedBy?.fullName ?? "Admin"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(r.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{r.reason}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          r.status === "PENDING"
                            ? "bg-amber-100 text-amber-800"
                            : r.status === "EXECUTED" || r.status === "APPROVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.status === "PENDING" ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            disabled={busyId === r.id}
                            onClick={() => decide(r.id, "APPROVE")}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 font-bold cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            disabled={busyId === r.id}
                            onClick={() => decide(r.id, "REJECT")}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 font-bold cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {r.reviewedBy?.fullName ?? "Reviewed"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
