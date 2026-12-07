import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE,
  PENDING_2FA_COOKIE,
  getClientIp,
  isStaffRole,
  recordAuditLog,
  signSessionToken,
  verifyToken,
} from "@/lib/auth";
import { decryptSecret, verifyTotpCode } from "@/lib/totp";

export async function POST(req: NextRequest) {
  try {
    const adminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const pendingToken = req.cookies.get(PENDING_2FA_COOKIE)?.value;
    const token = adminToken || pendingToken;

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
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Enter a valid 6-digit authenticator code" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive || !isStaffRole(user.role)) {
      return NextResponse.json({ error: "Account not authorized" }, { status: 403 });
    }

    if (!user.twoFactorSecret) {
      return NextResponse.json(
        { error: "2FA secret not initialized. Click 'Link Authenticator App' first." },
        { status: 400 }
      );
    }

    const rawSecret = decryptSecret(user.twoFactorSecret);
    const ok = verifyTotpCode(rawSecret, code, 1);
    const ip = getClientIp(req);

    if (!ok) {
      await recordAuditLog({
        adminId: user.id,
        action: "ADMIN_2FA_FAILED",
        ipAddress: ip,
        metadata: { email: user.email },
      });
      return NextResponse.json(
        { error: "Invalid 6-digit code. Check your authenticator app and try again." },
        { status: 401 }
      );
    }

    const wasFirstTimeSetup = !user.twoFactorEnabled;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        ...(payload.type === "pending_2fa"
          ? {
              lastLoginAt: new Date(),
              lastLoginIp: ip,
              loginCount: { increment: 1 },
              failedLoginAttempts: 0,
            }
          : {}),
      },
    });

    if (payload.type === "pending_2fa") {
      await prisma.users.updateMany({
        where: { userId: user.id },
        data: {
          lastLoginAt: new Date(),
          loginCount: { increment: 1 },
        },
      });
    }

    await recordAuditLog({
      adminId: user.id,
      action: wasFirstTimeSetup ? "ADMIN_2FA_ENROLLED" : "ADMIN_LOGIN_2FA_VERIFIED",
      reason: wasFirstTimeSetup
        ? "Linked TOTP Authenticator app"
        : "Verified 6-digit TOTP code on login",
      ipAddress: ip,
      metadata: { email: user.email, role: user.role },
    });

    const sessionToken = await signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      twoFactorVerified: true,
    });

    const res = NextResponse.json({
      ok: true,
      enrolled: wasFirstTimeSetup,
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
