import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE,
  PENDING_2FA_COOKIE,
  getClientIp,
  isStaffRole,
  recordAuditLog,
  signPendingTwoFactorToken,
  signSessionToken,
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

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      recordFailedAttempt(rateKey);
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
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

    if (user.twoFactorEnabled) {
      const pendingToken = await signPendingTwoFactorToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
      });

      const res = NextResponse.json({
        ok: true,
        requiresTwoFactor: true,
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
        maxAge: 60 * 10,
      });

      return res;
    }

    // 2FA not yet linked — let staff sign in directly and link 2FA from Settings
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ip,
        loginCount: { increment: 1 },
        failedLoginAttempts: 0,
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
      action: "ADMIN_LOGIN",
      reason: "Signed in with password (2FA not yet linked)",
      ipAddress: ip,
      metadata: { email: user.email, role: user.role },
    });

    const sessionToken = await signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      twoFactorVerified: false,
    });

    const res = NextResponse.json({
      ok: true,
      requiresTwoFactor: false,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    });

    res.cookies.set(ADMIN_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 8,
    });

    return res;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
