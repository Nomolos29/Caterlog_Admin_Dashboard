"use client";

import { useEffect, useState } from "react";
import { ShieldBan, Ban, FileDown, Trash2, Plus, MessageSquareOff } from "lucide-react";
import { useDialog } from "@/components/DialogProvider";

interface BlacklistRow {
  id: string;
  email: string | null;
  phone: string | null;
  cacNumber: string | null;
  bankAccountNum: string | null;
  reason: string;
  createdAt: string;
}

interface BlockedWaRow {
  id: string;
  phone: string;
  scope: string;
  vendorId: string | null;
  reason: string;
  metaBlocked: boolean;
  metaError: string | null;
  createdAt: string;
}

export default function SafetyAndBlacklistPage() {
  const dialog = useDialog();
  const [blacklist, setBlacklist] = useState<BlacklistRow[]>([]);
  const [blockedWa, setBlockedWa] = useState<BlockedWaRow[]>([]);
  const [vendors, setVendors] = useState<Array<{ id: string; businessName: string }>>([]);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // WhatsApp Block form
  const [waPhone, setWaPhone] = useState("");
  const [waScope, setWaScope] = useState("GLOBAL");
  const [waVendorId, setWaVendorId] = useState("");
  const [waReason, setWaReason] = useState("");

  // Dossier phone
  const [dossierPhone, setDossierPhone] = useState("");

  async function load() {
    const res = await fetch("/api/admin/safety");
    if (res.ok) {
      const data = await res.json();
      setBlacklist(data.blacklist ?? []);
      setBlockedWa(data.blockedWhatsapp ?? []);
      setVendors(data.vendors ?? []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleBlockWa(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/safety", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "BLOCK_WHATSAPP",
        phone: waPhone,
        scope: waScope,
        vendorId: waScope === "VENDOR" ? waVendorId : null,
        reason: waReason,
      }),
    });
    const data = await res.json();
    setNotice({ type: res.ok ? "ok" : "err", text: data.message || data.error });
    if (res.ok) {
      setWaPhone("");
      setWaReason("");
      await load();
    }
  }

  async function handleGenerateDossier(phoneToExport: string) {
    if (!phoneToExport.trim()) return;
    setNotice(null);
    const res = await fetch("/api/admin/safety", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "GENERATE_DOSSIER", phone: phoneToExport.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: data.error || "Failed to build dossier" });
      return;
    }
    const blob = new Blob([JSON.stringify(data.dossier, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `caterlog-meta-abuse-dossier-${phoneToExport.replace(/[^0-9]/g, "")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({
      type: "ok",
      text: `Meta Abuse Evidence Dossier downloaded for ${phoneToExport}. Attach to Meta Business Support Home.`,
    });
  }

  async function removeEntry(type: "WHATSAPP" | "BLACKLIST", id: string) {
    const ok = await dialog.confirm({
      title: type === "WHATSAPP" ? "Unblock WhatsApp Number?" : "Remove from Permanent Blacklist?",
      description:
        type === "WHATSAPP"
          ? "This phone number will be allowed to message Caterlog stores again (and unblocked on Meta API if configured)."
          : "Removing this entry allows these identifiers to register on Caterlog again.",
      confirmLabel: type === "WHATSAPP" ? "Unblock Number" : "Remove Entry",
      tone: "warning",
    });
    if (!ok) return;
    await fetch("/api/admin/safety", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
          <ShieldBan className="h-6 w-6 text-rose-600" />
          Safety, Permanent Blacklist &amp; WhatsApp Blocking
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Block abusive buyers/scammers via Meta Cloud API &amp; Caterlog-wide filters, manage permanently banned identifiers, and export Meta Abuse Evidence Dossiers.
        </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Block WhatsApp User Form */}
        <form
          onSubmit={handleBlockWa}
          className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xs"
        >
          <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MessageSquareOff className="h-4 w-4 text-rose-600" />
            Block Buyer / User on WhatsApp
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="WhatsApp Phone (e.g. +2348012345678)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <select
              value={waScope}
              onChange={(e) => setWaScope(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            >
              <option value="GLOBAL">Global (All Caterlog Stores)</option>
              <option value="VENDOR">Single Vendor Store Only</option>
            </select>
          </div>
          {waScope === "VENDOR" && (
            <select
              value={waVendorId}
              onChange={(e) => setWaVendorId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">Select vendor store...</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.businessName}
                </option>
              ))}
            </select>
          )}
          <input
            required
            value={waReason}
            onChange={(e) => setWaReason(e.target.value)}
            placeholder="Reason (e.g., Fake payment receipt scammer / abusive buyer)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Block on Caterlog &amp; Meta API
          </button>
        </form>

        {/* Meta Abuse Dossier Generator */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xs flex flex-col justify-between">
          <div className="space-y-2">
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileDown className="h-4 w-4 text-indigo-600" />
              Export Meta Abuse / Fraud Evidence Dossier
            </div>
            <p className="text-xs text-slate-500">
              Meta does not allow automated global WhatsApp bans via API. Generate a complete evidence package (chat transcripts, fraudulent orders, disputes, timestamps) to submit to Meta Business Support Home or law enforcement.
            </p>
            <input
              value={dossierPhone}
              onChange={(e) => setDossierPhone(e.target.value)}
              placeholder="Enter phone number to compile evidence..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <button
              type="button"
              onClick={() => handleGenerateDossier(dossierPhone)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5" /> Download Evidence Dossier (JSON)
            </button>
          </div>
        </div>
      </div>

      {/* Blocked WhatsApp Users Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-800">
          Blocked WhatsApp Numbers ({blockedWa.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Meta API Status</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {blockedWa.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No WhatsApp numbers blocked yet.
                  </td>
                </tr>
              ) : (
                blockedWa.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{b.phone}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {b.scope}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          b.metaBlocked
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {b.metaBlocked ? "META BLOCKED" : "CATERLOG FILTER ONLY"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{b.reason}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        onClick={() => handleGenerateDossier(b.phone)}
                        className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                      >
                        Dossier
                      </button>
                      <button
                        onClick={() => removeEntry("WHATSAPP", b.id)}
                        className="text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Permanent Platform Blacklist */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-800 flex items-center gap-2">
          <Ban className="h-4 w-4 text-rose-600" />
          Permanent Platform Blacklist — Anti-Re-Registration ({blacklist.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Email / Phone</th>
                <th className="px-4 py-3">CAC / Bank Account</th>
                <th className="px-4 py-3">Ban Reason</th>
                <th className="px-4 py-3">Banned At</th>
                <th className="px-4 py-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {blacklist.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No permanently blacklisted identifiers.
                  </td>
                </tr>
              ) : (
                blacklist.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{item.email ?? "—"}</div>
                      <div className="font-mono text-[11px] text-slate-500">{item.phone ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      CAC: {item.cacNumber ?? "—"} · Bank: {item.bankAccountNum ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-rose-700 font-medium">{item.reason}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => removeEntry("BLACKLIST", item.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
