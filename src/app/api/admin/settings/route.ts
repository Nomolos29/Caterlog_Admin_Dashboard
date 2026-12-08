import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { serializeBigInt } from "@/lib/money";
import type { UserRole } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [settings, staff, splitRules] = await Promise.all([
    prisma.platformSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    }),
    prisma.user.findMany({
      where: {
        role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] },
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
      },
    }),
    prisma.settlementSplitRule.findMany({
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: {
        Vendor: { select: { id: true, businessName: true, slug: true } },
      },
    }),
  ]);

  const currentStaff = staff.find((s) => s.id === auth.session.userId);

  return NextResponse.json(
    serializeBigInt({
      settings,
      // Only SUPER_ADMIN sees full staff directory
      staff: auth.session.role === "SUPER_ADMIN" ? staff : currentStaff ? [currentStaff] : [],
      splitRules: auth.session.role === "SUPER_ADMIN" ? splitRules : [],
      currentAdminRole: auth.session.role,
      currentUserTwoFactorEnabled: currentStaff?.twoFactorEnabled ?? false,
    })
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();

  if (body.action === "UPDATE_STAFF_ROLE") {
    const userId = String(body.userId ?? "");
    const role = String(body.role ?? "") as UserRole;
    if (!["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"].includes(role)) {
      return NextResponse.json({ error: "Invalid staff role" }, { status: 400 });
    }
    if (userId === auth.session.userId && role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Cannot demote your own Super Admin account" },
        { status: 400 }
      );
    }

    await prisma.user.update({ where: { id: userId }, data: { role } });
    await prisma.users.updateMany({ where: { userId }, data: { role } });

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: userId,
      action: "STAFF_ROLE_UPDATED",
      reason: `Changed staff role to ${role}`,
      ipAddress: auth.ipAddress,
      metadata: { role },
    });

    return NextResponse.json({ ok: true });
  }

  if (body.action === "UPSERT_SPLIT_RULE") {
    const vendorId = String(body.vendorId ?? "");
    const name = String(body.name ?? "Custom Split Rule").trim();
    const supplierShareBps = Number(body.supplierShareBps ?? 8000);
    const resellerShareBps = Number(body.resellerShareBps ?? 1850);
    const platformFeeBps = Number(body.platformFeeBps ?? 150);

    if (!vendorId || supplierShareBps + resellerShareBps + platformFeeBps !== 10000) {
      return NextResponse.json(
        { error: "vendorId is required and split BPS (supplier + reseller + platform) must sum to 10000 (100%)" },
        { status: 400 }
      );
    }

    const ruleId = typeof body.id === "string" && body.id ? body.id : crypto.randomUUID();
    const rule = await prisma.settlementSplitRule.upsert({
      where: { id: ruleId },
      update: {
        name,
        supplierShareBps,
        resellerShareBps,
        platformFeeBps,
        isActive: body.isActive !== false,
        updatedAt: new Date(),
      },
      create: {
        id: ruleId,
        vendorId,
        name,
        supplierShareBps,
        resellerShareBps,
        platformFeeBps,
        isActive: body.isActive !== false,
        updatedAt: new Date(),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "SPLIT_RULE_UPSERTED",
      reason: `Updated settlement split rule ${name}`,
      ipAddress: auth.ipAddress,
      metadata: { ruleId: rule.id, vendorId, supplierShareBps, resellerShareBps, platformFeeBps },
    });

    return NextResponse.json({ ok: true, rule });
  }

  const ngnUsdtRate = Number(body.ngnUsdtRate ?? 1620);
  const fxBufferPercent = Number(body.fxBufferPercent ?? 2.5);
  const platformFeeBps = Number(body.platformFeeBps ?? 150);
  const resellerTierUsd = Number(body.resellerTierUsd ?? 5);
  const standardTierUsd = Number(body.standardTierUsd ?? 10);
  const growthTierUsd = Number(body.growthTierUsd ?? 15);
  const proConciergeTierUsd = Number(body.proConciergeTierUsd ?? 20);
  const makerCheckerThresholdNaira = Number(body.makerCheckerThresholdNaira ?? 50000);

  if (
    !Number.isFinite(ngnUsdtRate) ||
    ngnUsdtRate <= 0 ||
    !Number.isFinite(platformFeeBps) ||
    platformFeeBps < 0 ||
    platformFeeBps > 5000
  ) {
    return NextResponse.json(
      { error: "Invalid FX rate or platform fee BPS (must be 0–5000)" },
      { status: 400 }
    );
  }

  const data = {
    ngnUsdtRate,
    fxBufferPercent: Math.max(0, fxBufferPercent),
    platformFeeBps: Math.round(platformFeeBps),
    resellerTierUsd: Math.max(0, resellerTierUsd),
    standardTierUsd: Math.max(0, standardTierUsd),
    growthTierUsd: Math.max(0, growthTierUsd),
    proConciergeTierUsd: Math.max(0, proConciergeTierUsd),
    maintenanceMode: Boolean(body.maintenanceMode),
    pausePayouts: Boolean(body.pausePayouts),
    pauseNewSignups: Boolean(body.pauseNewSignups),
    pauseWhatsappBot: Boolean(body.pauseWhatsappBot),
    makerCheckerThresholdKobo: BigInt(Math.max(0, Math.round(makerCheckerThresholdNaira * 100))),
    updatedById: auth.session.userId,
  };

  const updated = await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    action: "PLATFORM_SETTINGS_UPDATED",
    reason: "Updated dynamic platform pricing/FX/kill-switch controls",
    ipAddress: auth.ipAddress,
    metadata: {
      ngnUsdtRate: updated.ngnUsdtRate,
      platformFeeBps: updated.platformFeeBps,
      maintenanceMode: updated.maintenanceMode,
      pausePayouts: updated.pausePayouts,
      pauseNewSignups: updated.pauseNewSignups,
      pauseWhatsappBot: updated.pauseWhatsappBot,
    },
  });

  return NextResponse.json(serializeBigInt({ ok: true, settings: updated }));
}
