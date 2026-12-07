import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword, recordAuditLog, requireAdminApi } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const body = await req.json();
  const action = String(body.action ?? "").toUpperCase();

  // TEST_WHATSAPP is allowed for Support Agents too; destructive/financial actions require SUPER_ADMIN
  const allowedRoles =
    action === "TEST_WHATSAPP"
      ? (["SUPER_ADMIN", "SUPPORT_AGENT"] as const)
      : (["SUPER_ADMIN"] as const);

  const auth = await requireAdminApi(req, { allowedRoles: [...allowedRoles] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (action === "SUSPEND") {
    if (target.id === auth.session.userId) {
      return NextResponse.json(
        { error: "Cannot suspend your own Super Admin account" },
        { status: 400 }
      );
    }
    const updated = await prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: { id: true, isActive: true, email: true },
    });
    await prisma.users.updateMany({
      where: { userId: id },
      data: { isActive: false },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "USER_SUSPENDED",
      ipAddress: auth.ipAddress,
      metadata: { reason: body.reason ?? "Admin suspension" },
    });
    return NextResponse.json({ ok: true, user: updated });
  }

  if (action === "REACTIVATE") {
    const updated = await prisma.user.update({
      where: { id },
      data: { isActive: true, failedLoginAttempts: 0 },
      select: { id: true, isActive: true, email: true },
    });
    await prisma.users.updateMany({
      where: { userId: id },
      data: { isActive: true },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "USER_REACTIVATED",
      ipAddress: auth.ipAddress,
    });
    return NextResponse.json({ ok: true, user: updated });
  }

  if (action === "RESET_PASSWORD") {
    const tempPassword = `Cat#${crypto.randomBytes(5).toString("hex")}`;
    const newHash = await hashPassword(tempPassword);
    await prisma.user.update({
      where: { id },
      data: { passwordHash: newHash, failedLoginAttempts: 0, mustChangePassword: true },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "PASSWORD_RESET_FORCED",
      ipAddress: auth.ipAddress,
      metadata: { email: target.email },
    });
    return NextResponse.json({
      ok: true,
      message: "Temporary password generated and hashed.",
      temporaryPassword: tempPassword,
    });
  }

  if (action === "TEST_WHATSAPP") {
    const phoneId = target.whatsappPhoneId || process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const graphVersion = process.env.WHATSAPP_GRAPH_API_VERSION || "v21.0";
    let pingStatus: "CONNECTED" | "TOKEN_EXPIRED" | "DISCONNECTED" = "DISCONNECTED";
    let detail = "No WhatsApp Phone Number ID configured";

    if (phoneId && accessToken) {
      try {
        const graphRes = await fetch(
          `https://graph.facebook.com/${graphVersion}/${phoneId}?fields=id,verified_name,display_phone_number`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
          }
        );
        if (graphRes.ok) {
          const data = await graphRes.json();
          pingStatus = "CONNECTED";
          detail = `Verified WABA endpoint: ${data.display_phone_number ?? phoneId}`;
        } else if (graphRes.status === 401 || graphRes.status === 403) {
          pingStatus = "TOKEN_EXPIRED";
          detail = `Meta Graph returned ${graphRes.status}`;
        } else {
          pingStatus = "DISCONNECTED";
          detail = `Meta Graph returned ${graphRes.status}`;
        }
      } catch (err) {
        pingStatus = "DISCONNECTED";
        detail = err instanceof Error ? err.message : "Network error";
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        whatsappStatus: pingStatus,
        lastWebhookAt: pingStatus === "CONNECTED" ? new Date() : target.lastWebhookAt,
      },
      select: { id: true, whatsappStatus: true, lastWebhookAt: true },
    });
    await prisma.users.updateMany({
      where: { userId: id },
      data: { whatsappStatus: pingStatus },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "WHATSAPP_HEALTH_PING",
      ipAddress: auth.ipAddress,
      metadata: { pingStatus, detail },
    });

    return NextResponse.json({ ok: true, pingStatus, detail, user: updated });
  }

  if (action === "SET_TRUST_LEVEL") {
    const trustLevel = Number(body.trustLevel);
    if (![0, 1, 2].includes(trustLevel)) {
      return NextResponse.json(
        { error: "trustLevel must be 0, 1, or 2" },
        { status: 400 }
      );
    }
    const updated = await prisma.user.update({
      where: { id },
      data: { trustLevel },
      select: { id: true, trustLevel: true },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "USER_TRUST_LEVEL_UPDATED",
      reason: String(body.reason ?? `Updated trust level to Level ${trustLevel}`),
      ipAddress: auth.ipAddress,
      metadata: { previousTrustLevel: target.trustLevel, newTrustLevel: trustLevel },
    });
    return NextResponse.json({ ok: true, user: updated });
  }

  if (action === "RESET_2FA") {
    await prisma.user.update({
      where: { id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: undefined,
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: id,
      action: "ADMIN_2FA_RESET",
      reason: String(body.reason ?? "Super Admin reset 2FA for device re-enrollment"),
      ipAddress: auth.ipAddress,
      metadata: { email: target.email },
    });
    return NextResponse.json({
      ok: true,
      message: "2FA cleared. User will re-enroll on next login.",
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
