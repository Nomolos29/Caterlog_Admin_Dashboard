import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { notifyVendor } from "@/lib/platform-user";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const days = Math.max(30, Number(req.nextUrl.searchParams.get("days") ?? 90));
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [
    chatMsgCount,
    webhookCount,
    sessionCount,
    otpCount,
    commerceEventCount,
    accountUsers,
    vendors,
  ] = await Promise.all([
    prisma.chatMessage.count(),
    prisma.webhookEventLog.count(),
    prisma.vendorAuthSession.count(),
    prisma.otpVerification.count(),
    prisma.commerceEvent.count(),
    prisma.accountUser.findMany({
      where: {
        accountStatus: { not: "DELETED" },
        OR: [
          { lastActivityAt: { lt: cutoff } },
          { AND: [{ lastActivityAt: null }, { lastLoginAt: { lt: cutoff } }] },
          { AND: [{ lastActivityAt: null }, { lastLoginAt: null }, { createdAt: { lt: cutoff } }] },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 100,
    }),
    prisma.vendor.findMany({
      select: {
        id: true,
        businessName: true,
        storePaused: true,
        _count: { select: { Order: true, Product: true, PayoutWithdrawal: true } },
      },
    }),
  ]);

  const vendorMap = new Map(vendors.map((v) => [v.id, v]));

  const dormantAccounts = accountUsers.map((a) => {
    const v = a.primaryVendorId ? vendorMap.get(a.primaryVendorId) : null;
    const lastSeen = a.lastActivityAt ?? a.lastLoginAt ?? a.createdAt;
    const inactiveDays = Math.floor((Date.now() - lastSeen.getTime()) / (24 * 60 * 60 * 1000));
    const orderCount = v?._count.Order ?? 0;
    const payoutCount = v?._count.PayoutWithdrawal ?? 0;

    return {
      id: a.id,
      vendorId: v?.id ?? null,
      fullName: a.fullName,
      email: a.email,
      businessName: v?.businessName ?? null,
      accountStatus: a.accountStatus,
      lastSeenAt: lastSeen.toISOString(),
      inactiveDays,
      orderCount,
      productCount: v?._count.Product ?? 0,
      eligibleForHardPurge: orderCount === 0 && payoutCount === 0,
      storePaused: v?.storePaused ?? false,
    };
  });

  return NextResponse.json({
    daysThreshold: days,
    storage: {
      chatMessages: chatMsgCount,
      webhookLogs: webhookCount,
      vendorSessions: sessionCount,
      otpVerifications: otpCount,
      commerceEvents: commerceEventCount,
    },
    summary: {
      totalDormant: dormantAccounts.length,
      purgeableZeroOrder: dormantAccounts.filter((d) => d.eligibleForHardPurge).length,
      alreadyArchived: dormantAccounts.filter((d) => d.accountStatus === "DORMANT").length,
    },
    dormantAccounts,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const action = String(body.action ?? "").toUpperCase();

  if (action === "MARK_DORMANT_AND_WARN") {
    const days = Math.max(30, Number(body.days ?? 90));
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const candidates = await prisma.accountUser.findMany({
      where: {
        accountStatus: "ACTIVE",
        OR: [
          { lastActivityAt: { lt: cutoff } },
          { AND: [{ lastActivityAt: null }, { lastLoginAt: { lt: cutoff } }] },
          { AND: [{ lastActivityAt: null }, { lastLoginAt: null }, { createdAt: { lt: cutoff } }] },
        ],
      },
      select: { id: true, primaryVendorId: true },
    });

    for (const c of candidates) {
      await prisma.accountUser.update({
        where: { id: c.id },
        data: { accountStatus: "DORMANT", dormantAt: new Date(), updatedAt: new Date() },
      });
      if (c.primaryVendorId) {
        await prisma.vendor.update({
          where: { id: c.primaryVendorId },
          data: { storePaused: true, updatedAt: new Date() },
        });
        await notifyVendor({
          vendorId: c.primaryVendorId,
          category: "ACCOUNT",
          title: "Account Marked Dormant",
          message: `Your store has been inactive for over ${days} days and has been archived to conserve resources. Sign in anytime to reactivate.`,
        });
      }
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "DORMANT_SWEEP_EXECUTED",
      reason: `Marked ${candidates.length} accounts dormant (> ${days} days inactive)`,
      ipAddress: auth.ipAddress,
      metadata: { days, count: candidates.length },
    });

    return NextResponse.json({
      ok: true,
      message: `Marked ${candidates.length} inactive account(s) as DORMANT and paused their stores.`,
    });
  }

  if (action === "PRUNE_STORAGE") {
    const now = new Date();
    const d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const d90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const d180 = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);

    const [otps, sessions, webhooks, chats] = await Promise.all([
      prisma.otpVerification.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.vendorAuthSession.deleteMany({
        where: { OR: [{ expiresAt: { lt: d30 } }, { revokedAt: { lt: d30 } }] },
      }),
      prisma.webhookEventLog.deleteMany({
        where: { status: "PROCESSED", receivedAt: { lt: d90 } },
      }),
      prisma.chatMessage.deleteMany({ where: { createdAt: { lt: d180 } } }),
    ]);

    const totalFreed = otps.count + sessions.count + webhooks.count + chats.count;

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "DATABASE_STORAGE_PRUNED",
      reason: `Pruned ${totalFreed} expired/stale log rows`,
      ipAddress: auth.ipAddress,
      metadata: {
        otps: otps.count,
        sessions: sessions.count,
        webhooks: webhooks.count,
        chatMessages: chats.count,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Reclaimed ${totalFreed.toLocaleString()} rows (${otps.count} OTPs, ${sessions.count} sessions, ${webhooks.count} webhooks, ${chats.count} old chats).`,
    });
  }

  return NextResponse.json({ error: "Unsupported lifecycle action" }, { status: 400 });
}
