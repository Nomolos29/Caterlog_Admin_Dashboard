import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  recordAuditLog,
  requireAdminApi,
  revokeAllUserSessions,
} from "@/lib/auth";
import { notifyVendor, resolvePlatformOrStaffUser } from "@/lib/platform-user";
import { pingWhatsAppPhoneNumber } from "@/lib/integrations/meta";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const body = await req.json();
  const action = String(body.action ?? "").toUpperCase();

  const allowedRoles =
    action === "TEST_WHATSAPP"
      ? (["SUPER_ADMIN", "SUPPORT_AGENT"] as const)
      : (["SUPER_ADMIN"] as const);

  const auth = await requireAdminApi(req, { allowedRoles: [...allowedRoles] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const target = await resolvePlatformOrStaffUser(id);
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const auditTargetUserId = target.legacyUserId;

  if (action === "SUSPEND") {
    if (target.legacyUserId && target.legacyUserId === auth.session.userId) {
      return NextResponse.json(
        { error: "Cannot suspend your own Super Admin account" },
        { status: 400 }
      );
    }

    const reason = String(body.reason ?? "Admin suspension").trim();

    if (target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: { lockedUntil: new Date("2099-01-01T00:00:00Z"), updatedAt: new Date() },
      });
    }
    if (target.vendorId) {
      await prisma.vendorAuthSession.updateMany({
        where: { vendorId: target.vendorId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await notifyVendor({
        vendorId: target.vendorId,
        category: "SECURITY",
        title: "Account Suspended",
        message: `Your Caterlog account has been suspended by platform operations. Reason: ${reason}`,
      });
    }
    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: { isActive: false },
      });
      await prisma.users.updateMany({
        where: { userId: target.legacyUserId },
        data: { isActive: false },
      });
      await revokeAllUserSessions(target.legacyUserId);
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "USER_SUSPENDED",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        source: target.source,
        accountUserId: target.accountUserId,
        vendorId: target.vendorId,
        email: target.email,
        reason,
      },
    });
    return NextResponse.json({
      ok: true,
      user: { id: target.id, isActive: false, email: target.email },
    });
  }

  if (action === "REACTIVATE") {
    if (target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: { lockedUntil: null, failedLoginAttempts: 0, updatedAt: new Date() },
      });
    }
    if (target.vendorId) {
      await notifyVendor({
        vendorId: target.vendorId,
        category: "SECURITY",
        title: "Account Reactivated",
        message: "Your Caterlog account has been reactivated. You can sign in normally.",
      });
    }
    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: { isActive: true, failedLoginAttempts: 0, lockedUntil: null },
      });
      await prisma.users.updateMany({
        where: { userId: target.legacyUserId },
        data: { isActive: true },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "USER_REACTIVATED",
      ipAddress: auth.ipAddress,
      metadata: {
        source: target.source,
        accountUserId: target.accountUserId,
        vendorId: target.vendorId,
        email: target.email,
      },
    });
    return NextResponse.json({
      ok: true,
      user: { id: target.id, isActive: true, email: target.email },
    });
  }

  if (action === "RESET_PASSWORD") {
    const tempPassword = `Cat#${crypto.randomBytes(5).toString("hex")}`;
    const newHash = await hashPassword(tempPassword);

    if (target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: {
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date(),
        },
      });
    }
    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: {
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          mustChangePassword: true,
        },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "PASSWORD_RESET_FORCED",
      ipAddress: auth.ipAddress,
      metadata: {
        source: target.source,
        accountUserId: target.accountUserId,
        email: target.email,
      },
    });
    return NextResponse.json({
      ok: true,
      message: "Temporary password generated and hashed.",
      temporaryPassword: tempPassword,
    });
  }

  if (action === "TEST_WHATSAPP") {
    const phoneId = target.whatsappPhoneId || process.env.WHATSAPP_PHONE_NUMBER_ID || "";
    const ping = await pingWhatsAppPhoneNumber(phoneId);
    const detail = ping.ok
      ? `Verified WABA endpoint: ${ping.displayPhoneNumber ?? phoneId} (${ping.verifiedName ?? "Active"})`
      : ping.error || "WhatsApp verification failed";

    if (target.vendorId) {
      await prisma.vendor.update({
        where: { id: target.vendorId },
        data: {
          whatsappStatus: ping.status,
          ...(ping.ok ? { lastWebhookAt: new Date() } : {}),
          updatedAt: new Date(),
        },
      });
    }
    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: {
          whatsappStatus: ping.status,
          ...(ping.ok ? { lastWebhookAt: new Date() } : {}),
        },
      });
      await prisma.users.updateMany({
        where: { userId: target.legacyUserId },
        data: { whatsappStatus: ping.status },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "WHATSAPP_HEALTH_PING",
      ipAddress: auth.ipAddress,
      metadata: {
        vendorId: target.vendorId,
        accountUserId: target.accountUserId,
        pingStatus: ping.status,
        configured: ping.configured,
        detail,
      },
    });

    return NextResponse.json({
      ok: true,
      pingStatus: ping.status,
      configured: ping.configured,
      detail,
      user: { id: target.id, whatsappStatus: ping.status },
    });
  }

  if (action === "SET_TRUST_LEVEL") {
    const trustLevel = Number(body.trustLevel);
    if (![0, 1, 2].includes(trustLevel)) {
      return NextResponse.json(
        { error: "trustLevel must be 0, 1, or 2" },
        { status: 400 }
      );
    }

    if (target.vendorId) {
      await prisma.vendor.update({
        where: { id: target.vendorId },
        data: { trustLevel, updatedAt: new Date() },
      });
      await notifyVendor({
        vendorId: target.vendorId,
        category: "PAYOUTS",
        title: `Payout Trust Tier Updated to Level ${trustLevel}`,
        message:
          trustLevel === 2
            ? "You have been upgraded to Level 2 (Trusted): instant Monnify split payouts at checkout."
            : trustLevel === 1
            ? "You are on Level 1 (KYC Verified): payouts unlock upon courier pickup scan."
            : "Your payout tier is Level 0: payouts unlock upon courier delivery confirmation.",
      });
    }
    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: { trustLevel },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "USER_TRUST_LEVEL_UPDATED",
      reason: String(body.reason ?? `Updated trust level to Level ${trustLevel}`),
      ipAddress: auth.ipAddress,
      metadata: {
        vendorId: target.vendorId,
        accountUserId: target.accountUserId,
        previousTrustLevel: target.trustLevel,
        newTrustLevel: trustLevel,
      },
    });
    return NextResponse.json({ ok: true, user: { id: target.id, trustLevel } });
  }

  if (action === "RESET_2FA") {
    if (!target.legacyUserId) {
      return NextResponse.json(
        { error: "TOTP 2FA reset only applies to internal staff accounts" },
        { status: 400 }
      );
    }
    await prisma.user.update({
      where: { id: target.legacyUserId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        lastTotpStep: null,
        twoFactorBackupCodes: undefined,
      },
    });
    await revokeAllUserSessions(target.legacyUserId);
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "ADMIN_2FA_RESET",
      reason: String(body.reason ?? "Super Admin reset 2FA for device re-enrollment"),
      ipAddress: auth.ipAddress,
      metadata: { email: target.email },
    });
    return NextResponse.json({
      ok: true,
      message: "2FA cleared and active sessions revoked. Staff will re-enroll on next login.",
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
