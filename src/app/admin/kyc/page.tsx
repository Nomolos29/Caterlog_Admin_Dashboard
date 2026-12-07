"use client";

import { useEffect, useState, useCallback } from "react";
import { ShieldCheck, XCircle, FileCheck2, RefreshCw } from "lucide-react";

interface KycSubmissionRow {
  id: string;
  businessName: string;
  cacNumber: string;
  tinNumber: string | null;
  businessAddress: string | null;
  businessCategory: string | null;
  bankCode: string;
  bankName: string | null;
  accountNumber: string;
  resolvedAccountName: string;
  cacDocumentUploaded: boolean;
  idDocumentUploaded: boolean;
  status: "PENDING_REVIEW" | "VERIFIED" | "REJECTED" | "UNVERIFIED";
  reviewerNotes: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  Vendor: {
    id: string;
    businessName: string;
    slug: string;
    whatsappPhone: string | null;
    monnifySubAccountCode: string | null;
  };
}

export default function KycComplianceQueuePage() {
  const [submissions, setSubmissions] = useState<KycSubmissionRow[]>([]);
  const [summary, setSummary] = useState({ pending: 0, verified: 0, rejected: 0 });
  const [statusFilter, setStatusFilter] = useState("PENDING_REVIEW");
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/kyc?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSubmissions(data.submissions ?? []);
        setSummary(data.summary ?? { pending: 0, verified: 0, rejected: 0 });
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function decide(submissionId: string, decision: "VERIFIED" | "REJECTED") {
    setNotice(null);
    const res = await fetch("/api/admin/kyc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        submissionId,
        decision,
        reviewerNotes:
          notesById[submissionId] ||
          (decision === "VERIFIED" ? "Approved via Compliance Queue" : "Rejected via Compliance Queue"),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice({ type: "err", text: data.error ?? "Failed to submit decision" });
      return;
    }
    setNotice({ type: "ok", text: `KYC submission marked ${decision}.` });
    loadQueue();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            KYC &amp; Identity Compliance Queue
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review CAC, TIN, bank account name-matching, and ID uploads. Approving upgrades merchants to Trust Level 1.
          </p>
        </div>
        <button
          onClick={loadQueue}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Queue
        </button>
      </div>

      {/* Filter Summary Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        {[
          { key: "PENDING_REVIEW", label: "Pending Review", count: summary.pending, tone: "amber" },
          { key: "VERIFIED", label: "Verified", count: summary.verified, tone: "emerald" },
          { key: "REJECTED", label: "Rejected", count: summary.rejected, tone: "rose" },
          { key: "", label: "All Submissions", count: summary.pending + summary.verified + summary.rejected, tone: "slate" },
        ].map((tab) => (
          <button
            key={tab.key || "all"}
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
              statusFilter === tab.key
                ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/20"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="text-xs font-medium text-slate-500">{tab.label}</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {tab.count}
            </div>
          </button>
        ))}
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

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
          Loading KYC compliance queue...
        </div>
      ) : submissions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
          <FileCheck2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">Queue Clear</div>
          <p className="text-xs text-slate-500">
            No KYC submissions match the selected filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div
              key={sub.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {sub.businessName}
                  </h3>
                  <div className="text-xs text-slate-500">
                    Store: {sub.Vendor.businessName} ({sub.Vendor.slug}) · Submitted{" "}
                    {new Date(sub.submittedAt).toLocaleString()}
                  </div>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    sub.status === "VERIFIED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : sub.status === "REJECTED"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {sub.status}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-100 p-4 text-xs">
                <div>
                  <div className="text-slate-400">CAC Number</div>
                  <div className="font-mono font-bold text-slate-900">{sub.cacNumber}</div>
                </div>
                <div>
                  <div className="text-slate-400">TIN Number</div>
                  <div className="font-mono font-semibold text-slate-800">
                    {sub.tinNumber ?? "—"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Settlement Bank</div>
                  <div className="font-semibold text-slate-900">
                    {sub.bankName ?? sub.bankCode} ·{" "}
                    <span className="font-mono">{sub.accountNumber}</span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Resolved Account Name</div>
                  <div className="font-bold text-emerald-700">
                    {sub.resolvedAccountName}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-slate-400">Business Address &amp; Category</div>
                  <div className="text-slate-800">
                    {sub.businessAddress ?? "—"} ({sub.businessCategory ?? "General"})
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Uploaded Documents</div>
                  <div className="text-slate-800 font-medium">
                    CAC: {sub.cacDocumentUploaded ? "Uploaded" : "Missing"} · ID:{" "}
                    {sub.idDocumentUploaded ? "Uploaded" : "Missing"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Reviewer Notes</div>
                  <div className="text-slate-700">{sub.reviewerNotes ?? "—"}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={notesById[sub.id] ?? ""}
                  onChange={(e) =>
                    setNotesById((prev) => ({ ...prev, [sub.id]: e.target.value }))
                  }
                  placeholder="Reviewer note (optional)..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                />
                <button
                  onClick={() => decide(sub.id, "VERIFIED")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Approve KYC
                </button>
                <button
                  onClick={() => decide(sub.id, "REJECTED")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject KYC
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
