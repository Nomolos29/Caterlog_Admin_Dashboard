"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquareWarning, Plus, RefreshCw, Clock } from "lucide-react";
import { useDialog } from "@/components/DialogProvider";

interface DisputeItem {
  id: string;
  orderId: string;
  category: string;
  priority: string;
  status: string;
  summary: string;
  resolutionNotes: string | null;
  buyerPhone: string | null;
  slaDueAt: string | null;
  createdAt: string;
  order: { id: string; shortCode: string; status: string; escrowStatus: string } | null;
  vendor: { id: string; businessName: string } | null;
  assignee: { id: string; fullName: string } | null;
}

export default function DisputesPage() {
  const dialog = useDialog();
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [summary, setSummary] = useState({ open: 0, escalated: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    orderId: "",
    category: "NON_DELIVERY",
    priority: "HIGH",
    summary: "",
  });
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/disputes");
      if (res.ok) {
        const data = await res.json();
        setDisputes(data.disputes ?? []);
        setSummary(data.summary ?? { open: 0, escalated: 0, resolved: 0 });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/admin/disputes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Failed to open dispute");
      return;
    }
    setShowCreate(false);
    setForm({ orderId: "", category: "NON_DELIVERY", priority: "HIGH", summary: "" });
    await load();
  }

  async function updateStatus(disputeId: string, status: string) {
    const notes = await dialog.prompt({
      title: `Update Dispute Status → ${status.replace(/_/g, " ")}`,
      description: "Add resolution or progress notes for this dispute case.",
      inputLabel: "Resolution / Status Notes",
      placeholder: "e.g., Buyer refunded / Courier verified delivery",
      inputType: "textarea",
      confirmLabel: "Save Status",
      tone: status === "ESCALATED" ? "warning" : "default",
    });
    if (notes === null) return;
    await fetch("/api/admin/disputes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disputeId, status, resolutionNotes: notes }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <MessageSquareWarning className="h-6 w-6 text-orange-600" />
            Disputes & Escalation Inbox
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Structured buyer/vendor dispute case management with SLA tracking and direct order escrow links.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Open Dispute Case
          </button>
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
          <div className="text-xs text-slate-500 font-semibold">Open / Under Review</div>
          <div className="text-2xl font-extrabold text-orange-600 mt-1">{summary.open}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Escalated</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{summary.escalated}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Resolved / Closed</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.resolved}</div>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
        >
          <div className="text-sm font-bold text-slate-900">Create Dispute Case</div>
          {msg && <div className="text-xs font-semibold text-rose-600">{msg}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={form.orderId}
              onChange={(e) => setForm({ ...form, orderId: e.target.value })}
              placeholder="Order Short Code or UUID"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="NON_DELIVERY">Non-Delivery</option>
              <option value="WRONG_ITEM">Wrong / Damaged Item</option>
              <option value="PAYMENT_MISMATCH">Payment Mismatch</option>
              <option value="FRAUD_SUSPECTED">Suspected Fraud</option>
            </select>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="LOW">Low (24h SLA)</option>
              <option value="MEDIUM">Medium (24h SLA)</option>
              <option value="HIGH">High (12h SLA)</option>
              <option value="CRITICAL">Critical (4h SLA)</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={form.summary}
            onChange={(e) => setForm({ ...form, summary: e.target.value })}
            placeholder="Describe the dispute details and buyer/vendor claim..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-bold cursor-pointer"
            >
              Create Case
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading disputes...</div>
        ) : disputes.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No disputes logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Order & Vendor</th>
                  <th className="px-4 py-3">Category / Priority</th>
                  <th className="px-4 py-3">Summary</th>
                  <th className="px-4 py-3">SLA Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {disputes.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/orders/${d.orderId}`}
                        className="font-bold text-indigo-600 hover:underline"
                      >
                        {d.order?.shortCode ?? d.orderId.slice(0, 8)}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        {d.vendor?.businessName ?? "Vendor"} · {d.buyerPhone ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">{d.category}</div>
                      <span
                        className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          d.priority === "CRITICAL"
                            ? "bg-rose-100 text-rose-700"
                            : d.priority === "HIGH"
                            ? "bg-orange-100 text-orange-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {d.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">
                      <div>{d.summary}</div>
                      {d.resolutionNotes && (
                        <div className="text-[11px] text-emerald-700 mt-1">
                          Note: {d.resolutionNotes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {d.slaDueAt ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(d.slaDueAt).toLocaleString()}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {d.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <select
                        value={d.status}
                        onChange={(e) => updateStatus(d.id, e.target.value)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold bg-white"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                        <option value="ESCALATED">ESCALATED</option>
                        <option value="RESOLVED_BUYER">RESOLVED_BUYER</option>
                        <option value="RESOLVED_VENDOR">RESOLVED_VENDOR</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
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
