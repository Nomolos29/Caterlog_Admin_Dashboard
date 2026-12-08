import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE,
  PENDING_2FA_COOKIE,
  createAdminSession,
  getClientIp,
  hashPassword,
  isStaffRole,
  recordAuditLog,
  signSessionToken,
  verifyPassword,
  verifyToken,
} from "@/lib/auth";
import { decryptSecret, verifyTotpCodeWithStep } from "@/lib/totp";

const TOTP_WINDOW_MS = 10 * 60 * 1000;
const MAX_TOTP_ATTEMPTS = 5;
const totpAttempts = new Map<string, { count: number; resetAt: number }>();

function checkTotpRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = totpAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    totpAttempts.delete(key);
    return false;
  }
  return entry.count >= MAX_TOTP_ATTEMPTS;
}

function recordTotpFailure(key: string) {
  const now = Date.now();
  const entry = totpAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    totpAttempts.set(key, { count: 1, resetAt: now + TOTP_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export async function POST(req: NextRequest) {
  try {
    const adminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const pendingToken = req.cookies.get(PENDING_2FA_COOKIE)?.value;
    const token = pendingToken || adminToken;

    if (!token) {
      return NextResponse.json(
        { error: "Session expired. Please sign in again." },
        { status: 401 }
      );
    }

    const payload = await verifyToken(token);
    if (
      !payload ||
      (payload.type !== "admin_session" && payload.type !== "pending_2fa") ||
      !isStaffRole(payload.role)
    ) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const body = await req.json();
    const code = String(body.code ?? "").trim();
    const useBackupCode = Boolean(body.useBackupCode);
    const onboardingFlow = Boolean(body.onboardingFlow);

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive || !isStaffRole(user.role)) {
      return NextResponse.json({ error: "Account not authorized" }, { status: 403 });
    }

    if (user.mustChangePassword) {
      return NextResponse.json(
        { error: "Please change your temporary password first." },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const totpRateKey = `${ip}:${user.id}`;
    if (checkTotpRateLimit(totpRateKey)) {
      return NextResponse.json(
        { error: "Too many invalid 2FA attempts. Please wait 10 minutes or sign in again." },
        { status: 429 }
      );
    }

    let verified = false;
    let matchedTotpStep: number | null = null;
    let remainingBackupHashes: string[] | null = null;

    if (useBackupCode && user.twoFactorEnabled) {
      const storedHashes = Array.isArray(user.twoFactorBackupCodes)
        ? (user.twoFactorBackupCodes as string[])
        : [];
      const normalized = code.toUpperCase();
      for (let i = 0; i < storedHashes.length; i++) {
        if (await verifyPassword(normalized, storedHashes[i])) {
          verified = true;
          remainingBackupHashes = storedHashes.filter((_, idx) => idx !== i);
          break;
        }
      }
    } else {
      if (!/^\d{6}$/.test(code)) {
        return NextResponse.json(
          { error: "Enter a valid 6-digit authenticator code" },
          { status: 400 }
        );
      }
      if (!user.twoFactorSecret) {
        return NextResponse.json(
          { error: "2FA secret not initialized. Restart setup." },
          { status: 400 }
        );
      }
      const rawSecret = decryptSecret(user.twoFactorSecret);
      const check = verifyTotpCodeWithStep(rawSecret, code, 1);
      if (check.valid && check.matchedStep !== null) {
        // Prevent TOTP replay attacks
        if (user.lastTotpStep !== null && check.matchedStep <= user.lastTotpStep) {
          recordTotpFailure(totpRateKey);
          return NextResponse.json(
            { error: "This 6-digit code was already used. Wait for the next code." },
            { status: 401 }
          );
        }
        verified = true;
        matchedTotpStep = check.matchedStep;
      }
    }

    if (!verified) {
      recordTotpFailure(totpRateKey);
      await recordAuditLog({
        adminId: user.id,
        action: "ADMIN_2FA_FAILED",
        reason: useBackupCode ? "Invalid recovery backup code" : "Invalid 6-digit TOTP code",
        ipAddress: ip,
        metadata: { email: user.email },
      });
      return NextResponse.json(
        {
          error: useBackupCode
            ? "Invalid or already-used recovery backup code."
            : "Invalid 6-digit code. Check your authenticator app and try again.",
        },
        { status: 401 }
      );
    }

    totpAttempts.delete(totpRateKey);

    const wasFirstTimeSetup = !user.twoFactorEnabled;

    if (wasFirstTimeSetup) {
      const plainBackupCodes = generateBackupCodes(8);
      const hashedBackupCodes = await Promise.all(
        plainBackupCodes.map((c) => hashPassword(c))
      );

      await prisma.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: true,
          twoFactorBackupCodes: hashedBackupCodes,
          mustChangePassword: false,
        },
      });

      await recordAuditLog({
        adminId: user.id,
        action: "ADMIN_2FA_ENROLLED",
        reason: "Activated TOTP 2FA and generated 8 recovery backup codes",
        ipAddress: ip,
        metadata: { email: user.email, role: user.role },
      });

      // Per onboarding policy: clear pending cookie and require fresh login with new password + 2FA
      if (onboardingFlow || payload.type === "pending_2fa") {
        const res = NextResponse.json({
          ok: true,
          enrolled: true,
          mustReLogin: true,
          backupCodes: plainBackupCodes,
        });
        res.cookies.delete(PENDING_2FA_COOKIE);
        res.cookies.delete(ADMIN_SESSION_COOKIE);
        return res;
      }

      const sessionToken = await signSessionToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        twoFactorVerified: true,
      });

      const res = NextResponse.json({
        ok: true,
        enrolled: true,
        mustReLogin: false,
        backupCodes: plainBackupCodes,
      });
      res.cookies.set(ADMIN_SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 8,
      });
      return res;
    }

    // Standard 2FA login verification
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ip,
        loginCount: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...(matchedTotpStep !== null ? { lastTotpStep: matchedTotpStep } : {}),
        ...(remainingBackupHashes !== null
          ? { twoFactorBackupCodes: remainingBackupHashes }
          : {}),
      },
    });
    await prisma.users.updateMany({
      where: { userId: user.id },
      data: {
        lastLoginAt: new Date(),
        loginCount: { increment: 1 },
      },
    });

    await recordAuditLog({
      adminId: user.id,
      action: useBackupCode ? "ADMIN_LOGIN_BACKUP_CODE" : "ADMIN_LOGIN_2FA_VERIFIED",
      reason: useBackupCode
        ? "Signed in using 1-time recovery backup code"
        : "Signed in with 6-digit TOTP 2FA code",
      ipAddress: ip,
      metadata: { email: user.email, role: user.role },
    });

    const sessionId = crypto.randomUUID();
    const sessionToken = await signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      twoFactorVerified: true,
      sessionId,
    });

    await createAdminSession({
      userId: user.id,
      token: sessionToken,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    const res = NextResponse.json({
      ok: true,
      enrolled: false,
      mustReLogin: false,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    });

    res.cookies.delete(PENDING_2FA_COOKIE);
    res.cookies.set(ADMIN_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    return res;
  } catch (error) {
    console.error("2FA verify error:", error);
    return NextResponse.json({ error: "Failed to verify 2FA code" }, { status: 500 });
  }
}
