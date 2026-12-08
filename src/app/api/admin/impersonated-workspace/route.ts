import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  IMPERSONATION_COOKIE,
  isStaffRole,
  recordAuditLog,
  requireAdminApi,
  verifyToken,
} from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import { resolvePlatformOrStaffUser } from "@/lib/platform-user";
import type { CopilotMode, OrderStatus } from "@prisma/client";

async function resolveImpersonatedTarget(req: NextRequest, adminUserId: string) {
  const impToken = req.cookies.get(IMPERSONATION_COOKIE)?.value;
  if (!impToken) return null;

  const imp = await verifyToken(impToken);
  if (
    !imp ||
    imp.type !== "impersonation" ||
    !imp.targetUserId ||
    imp.impersonatedBy !== adminUserId
  ) {
    return null;
  }

  const target = await resolvePlatformOrStaffUser(imp.targetUserId);
  if (!target || isStaffRole(target.role)) {
    return null;
  }
  return target;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const target = await resolveImpersonatedTarget(req, auth.session.userId);
  if (!target) {
    return NextResponse.json(
      { error: "No active impersonation session. Select a user from the Users Directory." },
      { status: 400 }
    );
  }

  const vendor = target.vendorId
    ? await prisma.vendor.findUnique({
        where: { id: target.vendorId },
        include: {
          Product: { orderBy: { createdAt: "desc" }, take: 30 },
          Order: {
            orderBy: { createdAt: "desc" },
            take: 20,
            include: { Customer: { select: { name: true, whatsappPhone: true } } },
          },
          ShippingZone: { orderBy: { code: "asc" } },
          Discount: { orderBy: { startsAt: "desc" } },
          TeamMember: { orderBy: { invitedAt: "desc" } },
        },
      })
    : null;

  return NextResponse.json(
    serializeBigInt({
      adminRole: auth.session.role,
      user: {
        id: target.id,
        email: target.email,
        phone: target.phone ?? "—",
        fullName: target.fullName,
        businessName: target.businessName,
        role: target.role,
        isActive: target.isActive,
        isVerified: vendor?.verificationStatus === "VERIFIED",
        whatsappNumber: target.whatsappNumber,
        whatsappPhoneId: target.whatsappPhoneId,
        wabaId: target.wabaId,
        whatsappStatus: vendor?.whatsappStatus ?? (target.whatsappPhoneId ? "CONNECTED" : "DISCONNECTED"),
        monnifyAccountRef: vendor?.monnifySubAccountCode ?? null,
        kycStatus: vendor?.verificationStatus ?? "UNVERIFIED",
        trustLevel: target.trustLevel,
      },
      vendor: vendor
        ? {
            id: vendor.id,
            slug: vendor.slug,
            businessName: vendor.businessName,
            copilotMode: vendor.copilotMode,
            copilotIdleSeconds: vendor.copilotIdleSeconds,
            reservationTtlMinutes: vendor.reservationTtlMinutes,
            verificationStatus: vendor.verificationStatus,
            storePaused: vendor.storePaused,
            conservatorshipActive: vendor.conservatorshipActive,
            conservatorshipReason: vendor.conservatorshipReason,
            products: vendor.Product.map((p) => ({
              id: p.id,
              skuCode: p.skuCode,
              name: p.name,
              priceNaira: koboToNairaNumber(p.basePriceKobo),
              stockTotal: p.stockTotal,
              stockReserved: p.stockReserved,
              primaryImageUrl: p.primaryImageUrl,
              isActive: p.isActive,
            })),
            orders: vendor.Order.map((o) => ({
              id: o.id,
              shortCode: o.shortCode,
              status: o.status,
              channel: o.channel,
              totalNaira: koboToNairaNumber(o.totalAmountKobo),
              customer: o.Customer,
              createdAt: o.createdAt,
            })),
            shippingZones: vendor.ShippingZone.map((z) => ({
              id: z.id,
              code: z.code,
              name: z.name,
              feeNaira: koboToNairaNumber(z.feeKobo),
              estimatedDays: z.estimatedDays,
              isActive: z.isActive,
            })),
            discounts: vendor.Discount.map((d) => ({
              id: d.id,
              code: d.code,
              type: d.type,
              value: Number(d.value),
              usedCount: d.usedCount,
              isActive: d.isActive,
            })),
            teamMembers: vendor.TeamMember,
          }
        : null,
    })
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const target = await resolveImpersonatedTarget(req, auth.session.userId);
  if (!target) {
    return NextResponse.json(
      { error: "No active impersonation session" },
      { status: 400 }
    );
  }

  const body = await req.json();
  const action = String(body.action ?? "");

  if (action === "UPDATE_PRODUCT") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store for this user" }, { status: 404 });
    }
    const productId = String(body.productId ?? "");
    const stockTotal = Number(body.stockTotal ?? 0);
    const priceNaira = Number(body.priceNaira ?? 0);
    const primaryImageUrl = String(body.primaryImageUrl ?? "");

    const result = await prisma.product.updateMany({
      where: { id: productId, vendorId: target.vendorId },
      data: {
        stockTotal,
        basePriceKobo: BigInt(Math.round(priceNaira * 100)),
        ...(primaryImageUrl ? { primaryImageUrl } : {}),
        updatedAt: new Date(),
      },
    });
    if (result.count === 0) {
      return NextResponse.json(
        { error: "Product not found for impersonated vendor" },
        { status: 404 }
      );
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_PRODUCT_FIX",
      ipAddress: auth.ipAddress,
      metadata: {
        vendorId: target.vendorId,
        productId,
        stockTotal,
        priceNaira,
        primaryImageUrl,
      },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "UPDATE_WEBHOOK_SETTINGS") {
    const whatsappPhoneId = body.whatsappPhoneId ? String(body.whatsappPhoneId) : null;
    const wabaId = body.wabaId ? String(body.wabaId) : null;
    const copilotMode = (body.copilotMode ?? "FULL_AUTO") as CopilotMode;
    const copilotIdleSeconds = Number(body.copilotIdleSeconds ?? 60);

    if (target.legacyUserId) {
      await prisma.user.update({
        where: { id: target.legacyUserId },
        data: {
          whatsappPhoneId,
          wabaId,
          whatsappStatus: whatsappPhoneId ? "CONNECTED" : "PENDING_SETUP",
        },
      });
      await prisma.users.updateMany({
        where: { userId: target.legacyUserId },
        data: { whatsappStatus: whatsappPhoneId ? "CONNECTED" : "PENDING_SETUP" },
      });
    }

    if (target.vendorId) {
      await prisma.vendor.update({
        where: { id: target.vendorId },
        data: {
          whatsappPhoneId,
          wabaId,
          whatsappStatus: whatsappPhoneId ? "CONNECTED" : "PENDING_SETUP",
          copilotMode,
          copilotIdleSeconds,
          updatedAt: new Date(),
        },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_WEBHOOK_FIX",
      ipAddress: auth.ipAddress,
      metadata: {
        vendorId: target.vendorId,
        whatsappPhoneId,
        wabaId,
        copilotMode,
        copilotIdleSeconds,
      },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "UPDATE_ORDER_STATUS") {
    // Prevent privilege escalation: only SUPER_ADMIN can override order statuses
    if (auth.session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can override order statuses." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store for this user" }, { status: 404 });
    }
    const orderId = String(body.orderId ?? "");
    const status = String(body.status ?? "PAID") as OrderStatus;

    const result = await prisma.order.updateMany({
      where: { id: orderId, vendorId: target.vendorId },
      data: { status, updatedAt: new Date() },
    });
    if (result.count === 0) {
      return NextResponse.json(
        { error: "Order not found for impersonated vendor" },
        { status: 404 }
      );
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      orderId,
      action: "IMPERSONATED_ORDER_FIX",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, orderId, status },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "TOGGLE_STORE_PAUSE") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const paused = Boolean(body.paused);
    await prisma.vendor.update({
      where: { id: target.vendorId },
      data: { storePaused: paused, updatedAt: new Date() },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: paused ? "IMPERSONATED_STORE_PAUSED" : "IMPERSONATED_STORE_RESUMED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, paused },
    });
    return NextResponse.json({ ok: true, storePaused: paused });
  }

  if (action === "TOGGLE_SHIPPING_ZONE") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const zoneId = String(body.zoneId ?? "");
    const isActive = Boolean(body.isActive);
    await prisma.shippingZone.updateMany({
      where: { id: zoneId, vendorId: target.vendorId },
      data: { isActive },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_SHIPPING_ZONE_UPDATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, zoneId, isActive },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "TOGGLE_DISCOUNT") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const discountId = String(body.discountId ?? "");
    const isActive = Boolean(body.isActive);
    await prisma.discount.updateMany({
      where: { id: discountId, vendorId: target.vendorId },
      data: { isActive },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_DISCOUNT_UPDATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, discountId, isActive },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "REMOVE_TEAM_MEMBER") {
    if (!target.vendorId || auth.session.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Super Admin required" }, { status: 403 });
    }
    const memberId = String(body.memberId ?? "");
    await prisma.teamMember.deleteMany({
      where: { id: memberId, vendorId: target.vendorId },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_TEAM_MEMBER_REMOVED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, memberId },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
