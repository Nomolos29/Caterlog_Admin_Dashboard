import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import type { UserRole } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [settings, staff] = await Promise.all([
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
  ]);

  const currentStaff = staff.find((s) => s.id === auth.session.userId);

  return NextResponse.json({
    settings,
    staff,
    currentAdminRole: auth.session.role,
    currentUserTwoFactorEnabled: currentStaff?.twoFactorEnabled ?? false,
  });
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

  const updated = await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {
      ngnUsdtRate: Number(body.ngnUsdtRate ?? 1620),
      fxBufferPercent: Number(body.fxBufferPercent ?? 2.5),
      platformFeeBps: Number(body.platformFeeBps ?? 150),
      resellerTierUsd: Number(body.resellerTierUsd ?? 5),
      standardTierUsd: Number(body.standardTierUsd ?? 10),
      growthTierUsd: Number(body.growthTierUsd ?? 15),
      proConciergeTierUsd: Number(body.proConciergeTierUsd ?? 20),
      maintenanceMode: Boolean(body.maintenanceMode),
      updatedById: auth.session.userId,
    },
    create: {
      id: "default",
      ngnUsdtRate: Number(body.ngnUsdtRate ?? 1620),
      fxBufferPercent: Number(body.fxBufferPercent ?? 2.5),
      platformFeeBps: Number(body.platformFeeBps ?? 150),
      resellerTierUsd: Number(body.resellerTierUsd ?? 5),
      standardTierUsd: Number(body.standardTierUsd ?? 10),
      growthTierUsd: Number(body.growthTierUsd ?? 15),
      proConciergeTierUsd: Number(body.proConciergeTierUsd ?? 20),
      maintenanceMode: Boolean(body.maintenanceMode),
      updatedById: auth.session.userId,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    action: "PLATFORM_SETTINGS_UPDATED",
    reason: "Updated dynamic platform pricing/FX/maintenance controls",
    ipAddress: auth.ipAddress,
    metadata: {
      ngnUsdtRate: updated.ngnUsdtRate,
      fxBufferPercent: updated.fxBufferPercent,
      platformFeeBps: updated.platformFeeBps,
      maintenanceMode: updated.maintenanceMode,
    },
  });

  return NextResponse.json({ ok: true, settings: updated });
}
