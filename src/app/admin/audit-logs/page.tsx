"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield, Search, Download, Eye } from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface AuditRow {
  id: string;
  action: string;
  reason?: string | null;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
  admin: { email: string; fullName: string; role: string };
  targetUser: { id: string; email: string; fullName: string; businessName: string | null } | null;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [inspectLog, setInspectLog] = useState<AuditRow | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (actionFilter) params.set("action", actionFilter);
      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs ?? []);
        setTotalPages(data.pagination?.totalPages ?? 1);
      }
      setLoading(false);
    }
    load();
  }, [actionFilter, page]);

  function exportCsv() {
    downloadCsv(
      `caterlog-audit-logs-p${page}.csv`,
      ["Timestamp", "Action", "Admin", "Target", "IP", "Metadata"],
      logs.map((l) => [
        l.createdAt,
        l.action,
        l.admin.email,
        l.targetUser?.email ?? "",
        l.ipAddress ?? "",
        JSON.stringify(l.metadata ?? {}),
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Immutable Admin Audit Log
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Every impersonation session, KYC review, account suspension, and order override is recorded here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => {
                setPage(1);
                setActionFilter(e.target.value);
              }}
              placeholder="Filter by action..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs"
            />
          </div>
          <button
            onClick={exportCsv}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Admin Actor</th>
                <th className="px-5 py-3.5">Target User</th>
                <th className="px-5 py-3.5">IP &amp; Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                        <Shield className="h-3 w-3" />
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-slate-900 font-semibold">{log.admin.fullName}</div>
                      <div className="text-slate-500">{log.admin.email}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      {log.targetUser ? (
                        <Link
                          href={`/admin/users/${log.targetUser.id}`}
                          className="hover:text-emerald-700"
                        >
                          <div className="text-slate-900 font-medium">
                            {log.targetUser.businessName || log.targetUser.fullName}
                          </div>
                          <div className="text-slate-500">{log.targetUser.email}</div>
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500">
                      <div className="flex items-center justify-between gap-2">
                        <span>IP: {log.ipAddress ?? "—"}</span>
                        {log.metadata ? (
                          <button
                            onClick={() => setInspectLog(log)}
                            className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[10px] font-sans font-semibold text-slate-700 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> View JSON
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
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

      {inspectLog && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setInspectLog(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">{inspectLog.action}</div>
              <button
                onClick={() => setInspectLog(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 text-emerald-300 p-4 text-[11px]">
              {JSON.stringify(inspectLog.metadata, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
