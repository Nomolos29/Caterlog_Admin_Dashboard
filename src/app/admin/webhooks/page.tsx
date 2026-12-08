"use client";

import { useEffect, useState } from "react";
import { Webhook, RotateCcw, RefreshCw, Eye } from "lucide-react";

interface WebhookRow {
  id: string;
  provider: string;
  eventType: string;
  reference: string | null;
  orderId: string | null;
  signatureValid: boolean;
  status: string;
  errorMessage: string | null;
  payload: unknown;
  receivedAt: string;
}

export default function WebhooksPage() {
  const [events, setEvents] = useState<WebhookRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, failed: 0, processed: 0 });
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [selectedPayload, setSelectedPayload] = useState<WebhookRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const url = statusFilter
        ? `/api/admin/webhooks?status=${encodeURIComponent(statusFilter)}`
        : "/api/admin/webhooks";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setEvents(data.events ?? []);
        setSummary(data.summary ?? { total: 0, failed: 0, processed: 0 });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function handleReplay(webhookId: string) {
    setReplayingId(webhookId);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookId }),
      });
      const data = await res.json();
      setNotice(res.ok ? data.message : data.error || "Replay failed");
      await load();
    } finally {
      setReplayingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <Webhook className="h-6 w-6 text-cyan-600" />
            Webhook Inspector & Replay (DLQ)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Inspect raw Monnify, Meta, and courier webhooks and replay failed events safely.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {["", "FAILED", "PROCESSED"].map((st) => (
            <button
              key={st || "ALL"}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600"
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
          <div className="text-xs text-slate-500 font-semibold">Recent Webhooks</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Processed</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.processed}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-semibold">Failed / Invalid Sig</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{summary.failed}</div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-cyan-50 border border-cyan-200 px-4 py-3 text-xs font-semibold text-cyan-900">
          {notice}
        </div>
      )}

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading webhooks...</div>
        ) : events.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No webhook events recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Provider / Event</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Signature</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Received</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{e.provider}</div>
                      <div className="text-[11px] text-slate-500">{e.eventType}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {e.reference ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          e.signatureValid
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {e.signatureValid ? "VALID" : "INVALID"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          e.status === "PROCESSED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {e.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {new Date(e.receivedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setSelectedPayload(e)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" /> JSON
                        </button>
                        <button
                          disabled={replayingId === e.id}
                          onClick={() => handleReplay(e.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />{" "}
                          {replayingId === e.id ? "..." : "Replay"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedPayload && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setSelectedPayload(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                {selectedPayload.provider} · {selectedPayload.eventType}
              </div>
              <button
                onClick={() => setSelectedPayload(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 text-emerald-300 p-4 text-[11px]">
              {JSON.stringify(selectedPayload.payload, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
