import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  PENDING_2FA_COOKIE,
  getClientIp,
  isStaffRole,
  recordAuditLog,
  signPendingTwoFactorToken,
  verifyPassword,
} from "@/lib/auth";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): { limited: boolean; retryAfterMinutes: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.delete(key);
    return { limited: false, retryAfterMinutes: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      limited: true,
      retryAfterMinutes: Math.max(1, Math.ceil((entry.resetAt - now) / 60_000)),
    };
  }
  return { limited: false, retryAfterMinutes: 0 };
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const rateKey = `${ip}:${email}`;
    const rate = checkRateLimit(rateKey);
    if (rate.limited) {
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Try again in ${rate.retryAfterMinutes} minute(s).`,
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      recordFailedAttempt(rateKey);
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const mins = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000));
      return NextResponse.json(
        { error: `Account temporarily locked due to repeated failed attempts. Try again in ${mins} minute(s).` },
        { status: 429 }
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      recordFailedAttempt(rateKey);
      const nextFailed = user.failedLoginAttempts + 1;
      const shouldLock = nextFailed >= MAX_FAILED_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextFailed,
          ...(shouldLock ? { lockedUntil: new Date(Date.now() + LOGIN_WINDOW_MS) } : {}),
        },
      });
      await recordAuditLog({
        adminId: user.id,
        action: "ADMIN_LOGIN_FAILED",
        reason: shouldLock
          ? "Invalid password — account locked for 15 minutes"
          : "Invalid password attempt",
        ipAddress: ip,
        metadata: { email: user.email, failedCount: nextFailed },
      });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Account is suspended. Contact platform ops." },
        { status: 403 }
      );
    }

    if (!isStaffRole(user.role)) {
      return NextResponse.json(
        { error: "Access restricted to Super Admin, Support Agent, and Finance Officer" },
        { status: 403 }
      );
    }

    loginAttempts.delete(rateKey);

    // Always issue short-lived pending_2fa cookie (15m for onboarding/2FA pop-ups)
    const pendingToken = await signPendingTwoFactorToken(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
      },
      "15m"
    );

    const res = NextResponse.json({
      ok: true,
      requiresPasswordChange: user.mustChangePassword,
      requiresTwoFactorSetup: !user.twoFactorEnabled,
      requiresTwoFactor: !user.mustChangePassword && user.twoFactorEnabled,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    });

    res.cookies.set(PENDING_2FA_COOKIE, pendingToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 15,
    });

    return res;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
