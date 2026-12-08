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

  if (action === "BAN") {
    if (target.legacyUserId && target.legacyUserId === auth.session.userId) {
      return NextResponse.json(
        { error: "Cannot ban your own Super Admin account" },
        { status: 400 }
      );
    }

    const reason = String(body.reason ?? "").trim();
    if (reason.length < 4) {
      return NextResponse.json(
        { error: "A permanent ban reason (min 4 characters) is required" },
        { status: 400 }
      );
    }

    const vendor = target.vendorId
      ? await prisma.vendor.findUnique({ where: { id: target.vendorId } })
      : null;

    if (target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: {
          accountStatus: "BANNED",
          bannedAt: new Date(),
          banReason: reason,
          lockedUntil: new Date("2099-01-01T00:00:00Z"),
          updatedAt: new Date(),
        },
      });
    }

    if (vendor) {
      await prisma.$transaction([
        prisma.vendor.update({
          where: { id: vendor.id },
          data: {
            storePaused: true,
            whatsappStatus: "DISCONNECTED",
            whatsappPhoneId: null,
            updatedAt: new Date(),
          },
        }),
        prisma.vendorAuthSession.updateMany({
          where: { vendorId: vendor.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        prisma.product.updateMany({
          where: { vendorId: vendor.id },
          data: { isActive: false, updatedAt: new Date() },
        }),
        prisma.marketBoostListing.updateMany({
          where: { vendorId: vendor.id },
          data: { isPublished: false, updatedAt: new Date() },
        }),
        prisma.resellerProductListing.updateMany({
          where: { OR: [{ vendorId: vendor.id }, { resellerVendorId: vendor.id }] },
          data: { isActive: false },
        }),
      ]);

      await notifyVendor({
        vendorId: vendor.id,
        category: "SECURITY",
        title: "Account Permanently Banned",
        message: `Your Caterlog account and store have been permanently banned. Reason: ${reason}`,
      });
    }

    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: { isActive: false },
      });
      await revokeAllUserSessions(target.legacyUserId);
    }

    // Add identifiers to PlatformBlacklist to block re-registration
    await prisma.platformBlacklist.create({
      data: {
        email: target.email,
        phone: target.phone,
        kycIdentityHash: vendor?.kycIdentityHash ?? null,
        cacNumber: vendor?.cacNumber ?? null,
        bankAccountNum: vendor?.settlementAccountNum ?? null,
        reason,
        sourceUserId: target.id,
        bannedById: auth.session.userId,
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "USER_BANNED_PERMANENTLY",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        source: target.source,
        accountUserId: target.accountUserId,
        vendorId: target.vendorId,
        email: target.email,
        blacklisted: true,
      },
    });

    return NextResponse.json({
      ok: true,
      message: "Account permanently banned, storefront/bot disabled, and identifiers blacklisted.",
    });
  }

  if (action === "DELETE_ACCOUNT") {
    if (target.legacyUserId && target.legacyUserId === auth.session.userId) {
      return NextResponse.json(
        { error: "Cannot delete your own Super Admin account" },
        { status: 400 }
      );
    }

    const reason = String(body.reason ?? "Admin account deletion").trim();

    // Check for any financial records (CBN/FIRS retention rule: never hard-delete financial history)
    let financialCount = 0;
    if (target.vendorId) {
      const [orderCount, payoutCount, invoiceCount] = await Promise.all([
        prisma.order.count({ where: { vendorId: target.vendorId } }),
        prisma.payoutWithdrawal.count({ where: { vendorId: target.vendorId } }),
        prisma.subscriptionInvoice.count({ where: { vendorId: target.vendorId } }),
      ]);
      financialCount = orderCount + payoutCount + invoiceCount;
    }

    if (financialCount === 0 && target.source !== "LEGACY_USER") {
      // Safe Hard Delete (0 financial records) — reclaims DB space
      if (target.vendorId) {
        await prisma.vendor.delete({ where: { id: target.vendorId } });
      }
      if (target.accountUserId) {
        await prisma.accountUser.delete({ where: { id: target.accountUserId } });
      }

      await recordAuditLog({
        adminId: auth.session.userId,
        action: "USER_HARD_DELETED",
        reason,
        ipAddress: auth.ipAddress,
        metadata: {
          deletedEmail: target.email,
          accountUserId: target.accountUserId,
          vendorId: target.vendorId,
          financialRecords: 0,
        },
      });

      return NextResponse.json({
        ok: true,
        mode: "HARD_DELETED",
        message: "Account had 0 financial records and was permanently hard-deleted to reclaim DB space.",
      });
    }

    // Soft-Delete + PII Anonymization (preserves immutable financial/tax ledger)
    const anonSuffix = crypto.randomBytes(4).toString("hex");
    if (target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: {
          email: `deleted_${anonSuffix}@anonymized.caterlog`,
          fullName: "Deleted Account",
          phone: null,
          accountStatus: "DELETED",
          deletedAt: new Date(),
          lockedUntil: new Date("2099-01-01T00:00:00Z"),
          updatedAt: new Date(),
        },
      });
    }
    if (target.vendorId) {
      await prisma.$transaction([
        prisma.vendor.update({
          where: { id: target.vendorId },
          data: {
            storePaused: true,
            whatsappPhone: null,
            whatsappPhoneId: null,
            whatsappStatus: "DISCONNECTED",
            updatedAt: new Date(),
          },
        }),
        prisma.chatMessage.deleteMany({ where: { vendorId: target.vendorId } }),
        prisma.vendorAuthSession.deleteMany({ where: { vendorId: target.vendorId } }),
        prisma.otpVerification.deleteMany({ where: { vendorId: target.vendorId } }),
        prisma.product.updateMany({
          where: { vendorId: target.vendorId },
          data: { isActive: false, updatedAt: new Date() },
        }),
      ]);
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: "USER_SOFT_DELETED_ANONYMIZED",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        originalEmail: target.email,
        accountUserId: target.accountUserId,
        vendorId: target.vendorId,
        preservedFinancialRecords: financialCount,
      },
    });

    return NextResponse.json({
      ok: true,
      mode: "ANONYMIZED",
      message: `Account had ${financialCount} financial record(s). PII was anonymized, chat/session logs purged, and immutable financial records preserved for compliance.`,
    });
  }

  if (action === "TOGGLE_CONSERVATORSHIP") {
    if (!target.vendorId) {
      return NextResponse.json(
        { error: "No linked business/vendor found for this account" },
        { status: 400 }
      );
    }
    const enable = Boolean(body.enable);
    const reason = String(body.reason ?? "Emergency business conservatorship").trim();

    await prisma.vendor.update({
      where: { id: target.vendorId },
      data: {
        conservatorshipActive: enable,
        conservatorshipReason: enable ? reason : null,
        conservatorshipById: enable ? auth.session.userId : null,
        updatedAt: new Date(),
      },
    });

    if (enable && target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: { lockedUntil: new Date("2099-01-01T00:00:00Z"), updatedAt: new Date() },
      });
      await prisma.vendorAuthSession.updateMany({
        where: { vendorId: target.vendorId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else if (!enable && target.accountUserId) {
      await prisma.accountUser.update({
        where: { id: target.accountUserId },
        data: { lockedUntil: null, updatedAt: new Date() },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: auditTargetUserId,
      action: enable ? "BUSINESS_CONSERVATORSHIP_START" : "BUSINESS_CONSERVATORSHIP_END",
      reason,
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, accountUserId: target.accountUserId },
    });

    return NextResponse.json({
      ok: true,
      conservatorshipActive: enable,
      message: enable
        ? "Conservatorship active: owner locked out and exclusive business control granted to Super Admin."
        : "Conservatorship lifted and owner access restored.",
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
