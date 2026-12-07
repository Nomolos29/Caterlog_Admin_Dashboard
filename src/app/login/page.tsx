"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Eye,
  EyeOff,
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  Smartphone,
  Copy,
  Check,
  KeyRound,
  CheckCircle2,
  Download,
  Sparkles,
  X,
} from "lucide-react";

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return "/admin";
  if (raw.startsWith("/admin") && !raw.startsWith("//")) {
    return raw;
  }
  return "/admin";
}

type ModalMode = null | "change_password" | "setup_2fa" | "backup_codes" | "verify_2fa";

const AUTH_APPS = [
  { id: "google", name: "Google Authenticator", tag: "Recommended" },
  { id: "authy", name: "Twilio Authy", tag: "Cloud Sync" },
  { id: "1password", name: "1Password", tag: "Enterprise" },
  { id: "ms", name: "Microsoft Authenticator", tag: "TOTP Standard" },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [modal, setModal] = useState<ModalMode>(null);
  const [staffLabel, setStaffLabel] = useState<string>("");
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Pop-up 1: Change Password
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);

  // Pop-up 2: Activate 2FA
  const [selectedApp, setSelectedApp] = useState("google");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [totpCode, setTotpCode] = useState("");

  // Pop-up 3: Backup Codes
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Regular 2FA Verification Pop-up
  const [useBackupCode, setUseBackupCode] = useState(false);

  const pwdChecks = {
    length: newPassword.length >= 10,
    upper: /[A-Z]/.test(newPassword),
    lower: /[a-z]/.test(newPassword),
    number: /\d/.test(newPassword),
    symbol: /[^A-Za-z0-9]/.test(newPassword),
    match: newPassword.length > 0 && newPassword === confirmPassword,
  };
  const pwdReady = Object.values(pwdChecks).every(Boolean);

  async function initTwoFactorQr() {
    const setupRes = await fetch("/api/auth/2fa/setup", { method: "POST" });
    const setupData = await setupRes.json().catch(() => ({}));
    if (!setupRes.ok) {
      throw new Error(setupData.error ?? "Failed to initialize 2FA setup");
    }
    setQrDataUrl(setupData.qrDataUrl);
    setManualSecret(setupData.manualSecret);
    setTotpCode("");
    setModal("setup_2fa");
  }

  async function handleCredentialsSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setModalError(null);
    setBannerSuccess(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Unable to sign in. Check your email and password.");
        setSubmitting(false);
        return;
      }

      setStaffLabel(`${data.user?.fullName ?? email} · ${data.user?.role ?? "STAFF"}`);

      if (data.requiresPasswordChange) {
        setNewPassword("");
        setConfirmPassword("");
        setModal("change_password");
      } else if (data.requiresTwoFactorSetup) {
        await initTwoFactorQr();
      } else {
        setUseBackupCode(false);
        setTotpCode("");
        setModal("verify_2fa");
      }
      setSubmitting(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while signing in."
      );
      setSubmitting(false);
    }
  }

  async function handleFirstLoginPasswordChange(e: FormEvent) {
    e.preventDefault();
    if (!pwdReady) return;
    setModalError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/first-login/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error ?? "Failed to change password");
        setSubmitting(false);
        return;
      }

      if (data.requiresTwoFactorSetup) {
        await initTwoFactorQr();
      } else {
        setModal("verify_2fa");
      }
      setSubmitting(false);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Failed to save new password"
      );
      setSubmitting(false);
    }
  }

  async function handleActivate2fa(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode.trim(), onboardingFlow: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error ?? "Invalid 6-digit code");
        setSubmitting(false);
        return;
      }

      setBackupCodes(data.backupCodes ?? []);
      setModal("backup_codes");
      setSubmitting(false);
    } catch {
      setModalError("Network error while activating 2FA.");
      setSubmitting(false);
    }
  }

  function finishOnboardingAndReturnToLogin() {
    setModal(null);
    setPassword("");
    setTotpCode("");
    setBackupCodes([]);
    setBannerSuccess(
      "Security setup complete! Now sign in with your password and 6-digit 2FA code to enter the Control Plane."
    );
  }

  async function handleVerifyLogin2fa(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: totpCode.trim(),
          useBackupCode,
          onboardingFlow: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data.error ?? "Invalid verification code");
        setSubmitting(false);
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setModalError("Network error while verifying code.");
      setSubmitting(false);
    }
  }

  function downloadBackupCodes() {
    const content = [
      "Caterlog Super Admin — Emergency 2FA Recovery Backup Codes",
      `Account: ${email}`,
      `Generated: ${new Date().toISOString()}`,
      "",
      "Each code can be used ONCE if you lose access to your Authenticator App:",
      ...backupCodes.map((c, i) => `${i + 1}. ${c}`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "caterlog-2fa-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-sky-50 px-4 py-12 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-emerald-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-sky-200/40 blur-3xl" />

      <div className="relative w-full max-w-md space-y-6">
        {/* Bright Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-xl shadow-emerald-500/25">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 border border-emerald-200 px-3 py-0.5 text-[11px] font-semibold text-emerald-800 mb-2">
              <Sparkles className="h-3 w-3" />
              Caterlog Internal Control Plane
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Welcome Back, Team
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Sign in with your staff credentials — TOTP 2FA verification is enforced.
            </p>
          </div>
        </div>

        {/* Bright Login Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white/95 backdrop-blur-md p-6 sm:p-8 shadow-xl shadow-slate-200/60 space-y-5">
          {bannerSuccess && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{bannerSuccess}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Staff Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nomolos2019@gmail.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-500/25 transition cursor-pointer mt-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking credentials...
                </>
              ) : (
                "Sign In"
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Super Admin · Support Ops · Finance Officer · Protected by TOTP 2FA &amp; Audit Logging
        </p>
      </div>

      {/* POP-UP 1: FIRST-LOGIN CHANGE PASSWORD */}
      {modal === "change_password" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
                    Step 1 of 2 · First Login Security
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Change Your Password
                  </h2>
                </div>
              </div>
              <button
                onClick={() => setModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Welcome <strong>{staffLabel}</strong>! Replace your emailed temporary password with a strong personal password before activating 2FA.
            </p>

            {modalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleFirstLoginPasswordChange} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Strong Password
                </label>
                <div className="relative">
                  <input
                    type={showNewPwd ? "text" : "password"}
                    required
                    autoFocus
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 10 characters"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type={showNewPwd ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-[11px]">
                <CheckItem ok={pwdChecks.length} label="10+ characters" />
                <CheckItem ok={pwdChecks.upper} label="Uppercase (A-Z)" />
                <CheckItem ok={pwdChecks.lower} label="Lowercase (a-z)" />
                <CheckItem ok={pwdChecks.number} label="Number (0-9)" />
                <CheckItem ok={pwdChecks.symbol} label="Symbol (!@#$)" />
                <CheckItem ok={pwdChecks.match} label="Passwords match" />
              </div>

              <button
                type="submit"
                disabled={submitting || !pwdReady}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {submitting ? "Updating Password..." : "Save Password & Continue to 2FA"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* POP-UP 2: ACTIVATE 2FA */}
      {modal === "setup_2fa" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                    Mandatory Security · Activate 2FA
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Link Your Authenticator App
                  </h2>
                </div>
              </div>
              <button
                onClick={() => setModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            {/* Authenticator App Options */}
            <div className="grid grid-cols-2 gap-2">
              {AUTH_APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedApp(app.id)}
                  className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    selectedApp === app.id
                      ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">{app.name}</div>
                  <div className="text-[10px] text-emerald-700 font-medium">{app.tag}</div>
                </button>
              ))}
            </div>

            {qrDataUrl && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="rounded-2xl bg-white p-2.5 border border-slate-200 shadow-xs shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrDataUrl} alt="TOTP QR Code" className="w-40 h-40" />
                </div>
                <div className="space-y-2.5 flex-1 w-full">
                  <p className="text-xs text-slate-600">
                    Scan this QR code in your chosen authenticator app, or enter the secret key manually:
                  </p>
                  {manualSecret && (
                    <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-slate-800 truncate">
                        {manualSecret}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(manualSecret);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2000);
                        }}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
                      >
                        {copiedSecret ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        {copiedSecret ? "Copied" : "Copy"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleActivate2fa} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Enter 6-Digit Code to Activate 2FA
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-center text-lg font-mono tracking-[0.4em] text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || totpCode.length !== 6}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {submitting ? "Activating 2FA..." : "Verify & Generate Recovery Codes"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* POP-UP 3: SAVE 8 BACKUP RECOVERY CODES -> RETURN TO LOGIN */}
      {modal === "backup_codes" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                  2FA Activated Successfully
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Save Your 8 Recovery Codes
                </h2>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              Store these 8 one-time recovery codes in a safe place (like 1Password). If you ever lose your phone, these codes let you recover access.
            </p>

            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 border border-slate-200 p-3.5 font-mono text-xs text-slate-900">
              {backupCodes.map((c) => (
                <div
                  key={c}
                  className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-center font-semibold"
                >
                  {c}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(backupCodes.join("\n"));
                  setCopiedCodes(true);
                  setTimeout(() => setCopiedCodes(false), 2000);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {copiedCodes ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCodes ? "Copied All" : "Copy Codes"}
              </button>
              <button
                type="button"
                onClick={downloadBackupCodes}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download .txt
              </button>
            </div>

            <button
              type="button"
              onClick={finishOnboardingAndReturnToLogin}
              className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              I&apos;ve Saved My Codes — Go Back to Sign In
            </button>
          </div>
        </div>
      )}

      {/* REGULAR LOGIN POP-UP: 6-DIGIT 2FA VERIFICATION */}
      {modal === "verify_2fa" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                    Two-Factor Verification
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {useBackupCode ? "Enter Recovery Code" : "Enter 6-Digit 2FA Code"}
                  </h2>
                </div>
              </div>
              <button
                onClick={() => setModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Signing in as <strong>{staffLabel}</strong>.{" "}
              {useBackupCode
                ? "Enter one of your 8-character backup recovery codes (e.g. ABCD-1234)."
                : "Open your Authenticator App and enter the live 6-digit code."}
            </p>

            {modalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleVerifyLogin2fa} className="space-y-4">
              <input
                type="text"
                inputMode={useBackupCode ? "text" : "numeric"}
                maxLength={useBackupCode ? 9 : 6}
                required
                autoFocus
                value={totpCode}
                onChange={(e) =>
                  setTotpCode(
                    useBackupCode
                      ? e.target.value.toUpperCase()
                      : e.target.value.replace(/\D/g, "")
                  )
                }
                placeholder={useBackupCode ? "ABCD-1234" : "000000"}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center text-lg font-mono tracking-[0.35em] text-slate-900"
              />

              <button
                type="submit"
                disabled={submitting || (useBackupCode ? totpCode.length < 8 : totpCode.length !== 6)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  "Verify & Enter Control Plane"
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUseBackupCode((v) => !v);
                  setTotpCode("");
                  setModalError(null);
                }}
                className="w-full text-center text-xs font-medium text-indigo-600 hover:text-indigo-500 cursor-pointer"
              >
                {useBackupCode
                  ? "Use 6-digit Authenticator App code instead"
                  : "Lost your phone? Use a 1-time recovery backup code"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function CheckItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-1.5 ${ok ? "text-emerald-700 font-medium" : "text-slate-400"}`}>
      <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${ok ? "text-emerald-500" : "text-slate-300"}`} />
      <span>{label}</span>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-emerald-50/50 text-slate-500 text-sm">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
