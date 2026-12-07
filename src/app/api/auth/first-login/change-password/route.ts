import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  PENDING_2FA_COOKIE,
  getClientIp,
  hashPassword,
  isStaffRole,
  recordAuditLog,
  verifyPassword,
  verifyToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const pendingToken = req.cookies.get(PENDING_2FA_COOKIE)?.value;
    if (!pendingToken) {
      return NextResponse.json(
        { error: "Onboarding session expired. Please sign in again." },
        { status: 401 }
      );
    }

    const payload = await verifyToken(pendingToken);
    if (!payload || payload.type !== "pending_2fa" || !isStaffRole(payload.role)) {
      return NextResponse.json({ error: "Invalid onboarding session" }, { status: 401 });
    }

    const body = await req.json();
    const newPassword = String(body.newPassword ?? "");
    const confirmPassword = String(body.confirmPassword ?? "");

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "Passwords do not match" }, { status: 400 });
    }

    const strongEnough =
      newPassword.length >= 10 &&
      /[A-Z]/.test(newPassword) &&
      /[a-z]/.test(newPassword) &&
      /\d/.test(newPassword) &&
      /[^A-Za-z0-9]/.test(newPassword);

    if (!strongEnough) {
      return NextResponse.json(
        {
          error:
            "Password must be at least 10 characters and include uppercase, lowercase, a number, and a symbol.",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Account not found or inactive" }, { status: 404 });
    }

    const sameAsOld = await verifyPassword(newPassword, user.passwordHash);
    if (sameAsOld) {
      return NextResponse.json(
        { error: "New password must be different from your temporary password." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });

    await recordAuditLog({
      adminId: user.id,
      action: "ADMIN_FIRST_LOGIN_PASSWORD_CHANGED",
      reason: "Staff member replaced temporary password on first login",
      ipAddress: getClientIp(req),
      metadata: { email: user.email, role: user.role },
    });

    return NextResponse.json({
      ok: true,
      requiresTwoFactorSetup: !user.twoFactorEnabled,
    });
  } catch (error) {
    console.error("First-login password change error:", error);
    return NextResponse.json({ error: "Failed to update password" }, { status: 500 });
  }
}
