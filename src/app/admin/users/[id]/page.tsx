"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  UserCheck,
  Wifi,
  KeyRound,
  Ban,
  CheckCircle2,
  ShieldCheck,
  XCircle,
  Landmark,
  Store,
  Lock,
  MessageSquare,
  FileCheck2,
  History,
} from "lucide-react";

interface UserProfilePayload {
  user: {
    id: string;
    email: string;
    phone: string;
    fullName: string;
    businessName: string | null;
    role: string;
    isActive: boolean;
    isVerified: boolean;
    passwordStatus: string;
    lastLoginAt: string | null;
    lastLoginIp: string | null;
    loginCount: number;
    failedLoginAttempts: number;
    whatsappNumber: string | null;
    whatsappPhoneId: string | null;
    wabaId: string | null;
    whatsappStatus: string;
    lastWebhookAt: string | null;
    monnifyAccountRef: string | null;
    kycStatus: string;
    trustLevel?: number;
    twoFactorEnabled?: boolean;
    createdAt: string;
  };
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    role: string;
    baseCity: string | null;
    baseState: string | null;
    cacNumber: string | null;
    tinNumber: string | null;
    instagramHandle: string | null;
    copilotMode: string;
    copilotIdleSeconds: number;
    reservationTtlMinutes: number;
    verificationStatus: string;
    verifiedAt: string | null;
    settlementBankName: string | null;
    settlementBankCode: string | null;
    settlementAccountNum: string | null;
    settlementAccountName: string | null;
    monnifySubAccountCode: string | null;
    marketBoostPublished: boolean;
    marketBoostPlan: string | null;
    counts: { Product: number; Order: number; Customer: number };
    gmvNaira: number;
  } | null;
  kycSubmissions: Array<{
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
    status: string;
    reviewerNotes: string | null;
    submittedAt: string;
    reviewedAt: string | null;
  }>;
  payouts: Array<{
    id: string;
    reference: string;
    amountNaira: number;
    netAmountNaira: number;
    bankName: string;
    accountNumber: string;
    status: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    ipAddress: string | null;
    createdAt: string;
    admin: { email: string; fullName: string };
  }>;
  loginSessions?: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    revokedAt: string | null;
  }>;
  commerceEvents?: Array<{
    id: string;
    eventType: string;
    entityType: string;
    createdAt: string;
  }>;
}

export default function SingleUserProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const userId = params.id;

  const [data, setData] = useState<UserProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [kycNote, setKycNote] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function runAction(
    action: "SUSPEND" | "REACTIVATE" | "RESET_PASSWORD" | "TEST_WHATSAPP" | "RESET_2FA" | "SET_TRUST_LEVEL",
    extra?: Record<string, unknown>
  ) {
    setNotice(null);
    const res = await fetch(`/api/admin/users/${userId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: body.error ?? "Action failed" });
      return;
    }
    if (action === "RESET_PASSWORD" && body.temporaryPassword) {
      setNotice({
        type: "ok",
        text: `Temporary password generated & hashed: ${body.temporaryPassword}`,
      });
    } else if (action === "TEST_WHATSAPP") {
      setNotice({
        type: body.pingStatus === "CONNECTED" ? "ok" : "err",
        text: `WhatsApp Health Ping: ${body.pingStatus} — ${body.detail}`,
      });
    } else {
      setNotice({ type: "ok", text: `${action} completed successfully.` });
    }
    loadProfile();
  }

  async function handleImpersonate() {
    const res = await fetch("/api/admin/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUserId: userId,
        reason: "Super Admin profile inspection",
      }),
    });
    if (res.ok) {
      router.push("/admin/impersonated");
      router.refresh();
    }
  }

  async function handleKycDecision(
    submissionId: string,
    decision: "VERIFIED" | "REJECTED"
  ) {
    setNotice(null);
    const res = await fetch(`/api/admin/users/${userId}/kyc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        submissionId,
        decision,
        reviewerNotes: kycNote || (decision === "VERIFIED" ? "Approved by Super Admin" : "Rejected by Super Admin"),
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: body.error ?? "Failed to update KYC" });
      return;
    }
    setNotice({ type: "ok", text: `KYC marked as ${decision}.` });
    loadProfile();
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Loading user profile &amp; verification details...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-3">
        <p className="text-sm text-slate-600">User not found.</p>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Users
        </Link>
      </div>
    );
  }

  const { user, vendor, kycSubmissions, payouts, auditLogs } = data;
  const initials = (user.businessName || user.fullName)
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-6">
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to All Users
      </Link>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Profile Hero Header */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-900 text-white text-lg font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">
                {user.businessName || user.fullName}
              </h1>
              <span className="rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                {user.role}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  user.isActive
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {user.isActive ? "Active" : "Suspended"}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  user.kycStatus === "VERIFIED"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
              >
                KYC: {user.kycStatus}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {user.fullName} · {user.email} · <span className="font-mono">{user.phone}</span>
            </p>
            <p className="text-xs text-slate-400 mt-0.5 font-mono">ID: {user.id}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleImpersonate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-xs transition cursor-pointer"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Login As User
          </button>
          <button
            onClick={() => runAction("TEST_WHATSAPP")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <Wifi className="h-3.5 w-3.5" />
            Ping WhatsApp
          </button>
          <button
            onClick={() => runAction("RESET_PASSWORD")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Reset Password
          </button>
          <button
            onClick={() => runAction("RESET_2FA")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Reset 2FA
          </button>
          {user.isActive ? (
            <button
              onClick={() => runAction("SUSPEND")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-700 transition cursor-pointer"
            >
              <Ban className="h-3.5 w-3.5" />
              Suspend
            </button>
          ) : (
            <button
              onClick={() => runAction("REACTIVATE")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Reactivate
            </button>
          )}
        </div>
      </div>

      {/* Auth Telemetry + WhatsApp Cloud API */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <DetailCard title="Authentication & Login Telemetry" icon={Lock}>
          <KvRow label="Registered Email" value={user.email} />
          <KvRow label="Login Phone" value={user.phone} mono />
          <KvRow label="Password Status" value={user.passwordStatus} badge="emerald" />
          <KvRow label="Email / Account Verified" value={user.isVerified ? "Verified" : "Unverified"} />
          <KvRow label="Total Logins" value={String(user.loginCount)} />
          <KvRow label="Failed Login Attempts" value={String(user.failedLoginAttempts)} />
          <KvRow label="Last Login IP" value={user.lastLoginIp ?? "—"} mono />
          <KvRow
            label="Last Login At"
            value={user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "Never"}
          />
        </DetailCard>

        <DetailCard title="WhatsApp Cloud API & Co-Pilot" icon={MessageSquare}>
          <KvRow label="WhatsApp Business Phone" value={user.whatsappNumber ?? "—"} mono />
          <KvRow label="Meta Phone Number ID" value={user.whatsappPhoneId ?? "—"} mono />
          <KvRow label="WABA ID" value={user.wabaId ?? "—"} mono />
          <KvRow
            label="Webhook Status"
            value={user.whatsappStatus}
            badge={user.whatsappStatus === "CONNECTED" ? "emerald" : "amber"}
          />
          <KvRow
            label="Last Webhook Received"
            value={user.lastWebhookAt ? new Date(user.lastWebhookAt).toLocaleString() : "Never"}
          />
          {vendor && (
            <>
              <KvRow label="Co-Pilot Mode" value={`${vendor.copilotMode} (${vendor.copilotIdleSeconds}s idle)`} />
              <KvRow label="Stock Hold TTL" value={`${vendor.reservationTtlMinutes} mins`} />
              <KvRow label="Instagram Handle" value={vendor.instagramHandle ?? "—"} />
            </>
          )}
        </DetailCard>
      </div>

      {/* KYC & Verification Submissions */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                KYC &amp; Business Verification Details
              </h2>
              <p className="text-xs text-slate-500">
                CAC, TIN, bank account name-matching, and document verification records
              </p>
            </div>
          </div>
          {vendor && (
            <span className="text-xs font-semibold text-slate-600">
              Vendor Status: <strong className="text-slate-900">{vendor.verificationStatus}</strong>
            </span>
          )}
        </div>

        {kycSubmissions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No KYC submissions recorded for this user yet.
          </div>
        ) : (
          <div className="space-y-4">
            {kycSubmissions.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{sub.businessName}</div>
                    <div className="text-xs text-slate-500">
                      Submitted {new Date(sub.submittedAt).toLocaleString()}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold border ${
                      sub.status === "VERIFIED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : sub.status === "REJECTED"
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {sub.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <div className="text-slate-400">CAC Number</div>
                    <div className="font-mono font-semibold text-slate-800">{sub.cacNumber}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">TIN Number</div>
                    <div className="font-mono font-semibold text-slate-800">{sub.tinNumber ?? "—"}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Settlement Bank &amp; Account</div>
                    <div className="font-semibold text-slate-800">
                      {sub.bankName ?? sub.bankCode} · <span className="font-mono">{sub.accountNumber}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Resolved Account Name</div>
                    <div className="font-semibold text-emerald-700">{sub.resolvedAccountName}</div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="text-slate-400">Business Address &amp; Category</div>
                    <div className="text-slate-800">
                      {sub.businessAddress ?? "—"} ({sub.businessCategory ?? "General"})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Documents Uploaded</div>
                    <div className="text-slate-800">
                      CAC: {sub.cacDocumentUploaded ? "Yes" : "No"} · ID:{" "}
                      {sub.idDocumentUploaded ? "Yes" : "No"}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Reviewer Notes</div>
                    <div className="text-slate-800">{sub.reviewerNotes ?? "—"}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                  <input
                    type="text"
                    value={kycNote}
                    onChange={(e) => setKycNote(e.target.value)}
                    placeholder="Optional reviewer note..."
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    onClick={() => handleKycDecision(sub.id, "VERIFIED")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Approve KYC
                  </button>
                  <button
                    onClick={() => handleKycDecision(sub.id, "REJECTED")}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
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

      {/* Monnify Settlement & Store Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <DetailCard title="Monnify Settlement & Payouts" icon={Landmark}>
          <KvRow label="Monnify Sub-Account" value={vendor?.monnifySubAccountCode ?? user.monnifyAccountRef ?? "Not linked"} mono />
          <KvRow label="Settlement Bank" value={vendor?.settlementBankName ?? "—"} />
          <KvRow label="Settlement Account" value={vendor?.settlementAccountNum ?? "—"} mono />
          <KvRow label="Account Name" value={vendor?.settlementAccountName ?? "—"} />
          <div className="py-2.5 flex items-center justify-between gap-4 text-xs">
            <span className="text-slate-500">Trust &amp; Payout Tier</span>
            <select
              value={user.trustLevel ?? 0}
              onChange={(e) =>
                runAction("SET_TRUST_LEVEL", { trustLevel: Number(e.target.value) })
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
            >
              <option value={0}>Level 0 (Delivery Unlock)</option>
              <option value={1}>Level 1 (Pickup Unlock)</option>
              <option value={2}>Level 2 (Instant Split)</option>
            </select>
          </div>
          <KvRow label="Recent Withdrawals" value={`${payouts.length} recorded`} />
          {payouts.length > 0 && (
            <div className="pt-2 space-y-1.5">
              {payouts.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-mono text-slate-700">{p.reference}</span>
                  <span className="font-semibold text-emerald-700">
                    ₦{p.netAmountNaira.toLocaleString()} ({p.status})
                  </span>
                </div>
              ))}
            </div>
          )}
        </DetailCard>

        <DetailCard title="Linked Storefront & Catalog" icon={Store}>
          {vendor ? (
            <>
              <KvRow label="Store Slug" value={vendor.slug} mono />
              <KvRow label="Location" value={`${vendor.baseCity ?? "—"}, ${vendor.baseState ?? "—"}`} />
              <KvRow label="Verified Store GMV" value={`₦${vendor.gmvNaira.toLocaleString()}`} badge="emerald" />
              <KvRow label="Catalog SKUs" value={String(vendor.counts.Product)} />
              <KvRow label="Total Orders" value={String(vendor.counts.Order)} />
              <KvRow label="Customers" value={String(vendor.counts.Customer)} />
              <KvRow
                label="Market Boost"
                value={vendor.marketBoostPublished ? `Published (${vendor.marketBoostPlan})` : "Not subscribed"}
              />
            </>
          ) : (
            <div className="text-xs text-slate-500 py-4">
              No linked Vendor storefront record.
            </div>
          )}
        </DetailCard>
      </div>

      {/* Unified Account History: Login Sessions, Commerce Activity & Admin Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <History className="h-4 w-4 text-sky-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Account Login &amp; Activity History
            </h2>
          </div>
          {!data.loginSessions?.length && !data.commerceEvents?.length ? (
            <p className="text-xs text-slate-500">No session or commerce events recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
              {(data.loginSessions ?? []).map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-sky-700">LOGIN_SESSION</span>
                    <span className="text-slate-500 ml-2">IP: {s.ipAddress ?? "—"}</span>
                    {s.revokedAt && (
                      <span className="ml-2 rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                        REVOKED
                      </span>
                    )}
                  </div>
                  <div className="text-slate-400 whitespace-nowrap">
                    {new Date(s.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
              {(data.commerceEvents ?? []).map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-indigo-700">{ev.eventType}</span>
                    <span className="text-slate-500 ml-2">({ev.entityType})</span>
                  </div>
                  <div className="text-slate-400 whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <History className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Admin Actions on This User
            </h2>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No admin actions logged for this user yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-mono font-semibold text-emerald-700">{log.action}</span>
                    <span className="text-slate-500 ml-2">by {log.admin.email}</span>
                  </div>
                  <div className="text-slate-400 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()} · {log.ipAddress ?? "—"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailCard({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
      <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-slate-100">
        <div className="h-8 w-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <Icon className="h-4 w-4" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      </div>
      <div className="divide-y divide-slate-100">{children}</div>
    </div>
  );
}

function KvRow({
  label,
  value,
  mono,
  badge,
}: {
  label: string;
  value: string;
  mono?: boolean;
  badge?: "emerald" | "amber";
}) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-4 text-xs">
      <span className="text-slate-500">{label}</span>
      {badge ? (
        <span
          className={`rounded-full px-2.5 py-0.5 font-semibold border ${
            badge === "emerald"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-amber-50 text-amber-700 border-amber-200"
          }`}
        >
          {value}
        </span>
      ) : (
        <span className={`font-medium text-slate-900 text-right ${mono ? "font-mono" : ""}`}>
          {value}
        </span>
      )}
    </div>
  );
}
