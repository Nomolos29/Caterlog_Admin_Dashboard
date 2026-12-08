"use client";

import { useEffect, useState } from "react";
import { Megaphone, Send, Users } from "lucide-react";

interface BroadcastRow {
  id: string;
  title: string;
  message: string;
  channel: string;
  audience: string;
  recipientCount: number;
  createdAt: string;
}

export default function BroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState<BroadcastRow[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("ALL");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/broadcasts");
    if (res.ok) {
      const data = await res.json();
      setBroadcasts(data.broadcasts ?? []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/broadcasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, audience, channel: "IN_APP" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Failed to send broadcast");
      } else {
        setNotice(
          `Broadcast delivered to ${data.broadcast.recipientCount} merchant notification feeds.`
        );
        setTitle("");
        setMessage("");
        await load();
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
          <Megaphone className="h-6 w-6 text-fuchsia-600" />
          Platform Broadcasts
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Push targeted operational announcements directly into merchants&apos; live Caterlog notification feeds.
        </p>
      </div>

      <form
        onSubmit={handleSend}
        className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement title (e.g., Scheduled Pickup Cutoff Update)"
            className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <select
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Merchants & Resellers</option>
            <option value="VENDORS">Primary Vendors Only</option>
            <option value="RESELLERS">Dropshippers / Resellers Only</option>
            <option value="VERIFIED">KYC Verified Only</option>
            <option value="UNVERIFIED">Unverified Accounts Only</option>
          </select>
        </div>
        <textarea
          required
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write your announcement message..."
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
        />
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
            {notice}
          </div>
        )}
        <div className="flex justify-end">
          <button
            disabled={sending}
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? "Broadcasting..." : "Send Broadcast"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-700">
          Sent Broadcast History
        </div>
        {broadcasts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No broadcasts sent yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {broadcasts.map((b) => (
              <div key={b.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-2xl">
                  <div className="text-sm font-bold text-slate-900">{b.title}</div>
                  <div className="text-xs text-slate-600">{b.message}</div>
                </div>
                <div className="text-right text-[11px] text-slate-500 space-y-1">
                  <div className="inline-flex items-center gap-1 rounded-full bg-fuchsia-50 text-fuchsia-700 px-2.5 py-0.5 font-bold">
                    <Users className="h-3 w-3" /> {b.recipientCount} ({b.audience})
                  </div>
                  <div>{new Date(b.createdAt).toLocaleString()}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
