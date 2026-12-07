import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  IMPERSONATION_COOKIE,
  recordAuditLog,
  requireAdminApi,
  verifyToken,
} from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import type { CopilotMode, OrderStatus } from "@prisma/client";

async function resolveImpersonatedUser(req: NextRequest) {
  const impToken = req.cookies.get(IMPERSONATION_COOKIE)?.value;
  if (!impToken) return null;

  const imp = await verifyToken(impToken);
  if (!imp || imp.type !== "impersonation" || !imp.targetUserId) {
    return null;
  }

  const user = await prisma.user.findUnique({ where: { id: imp.targetUserId } });
  if (!user || user.role === "SUPER_ADMIN" || user.role === "SUPPORT_AGENT") {
    return null;
  }
  return user;
}

async function findLinkedVendor(user: { phone: string; whatsappPhoneId: string | null }) {
  return prisma.vendor.findFirst({
    where: {
      OR: [
        { whatsappPhone: user.phone },
        ...(user.whatsappPhoneId ? [{ whatsappPhoneId: user.whatsappPhoneId }] : []),
      ],
    },
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const user = await resolveImpersonatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "No active impersonation session. Select a user from the Users Directory." },
      { status: 400 }
    );
  }

  const vendor = await prisma.vendor.findFirst({
    where: {
      OR: [
        { whatsappPhone: user.phone },
        ...(user.whatsappPhoneId ? [{ whatsappPhoneId: user.whatsappPhoneId }] : []),
      ],
    },
    include: {
      Product: { orderBy: { createdAt: "desc" }, take: 25 },
      Order: {
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { Customer: { select: { name: true, whatsappPhone: true } } },
      },
      ShippingZone: true,
      Discount: true,
    },
  });

  return NextResponse.json(
    serializeBigInt({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        businessName: user.businessName,
        role: user.role,
        isActive: user.isActive,
        isVerified: user.isVerified,
        whatsappNumber: user.whatsappNumber,
        whatsappPhoneId: user.whatsappPhoneId,
        wabaId: user.wabaId,
        whatsappStatus: user.whatsappStatus,
        monnifyAccountRef: user.monnifyAccountRef,
        kycStatus: user.kycStatus,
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
            shippingZones: vendor.ShippingZone,
            discounts: vendor.Discount,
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

  const user = await resolveImpersonatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "No active impersonation session" },
      { status: 400 }
    );
  }

  const linkedVendor = await findLinkedVendor(user);
  const body = await req.json();
  const action = String(body.action ?? "");

  if (action === "UPDATE_PRODUCT") {
    if (!linkedVendor) {
      return NextResponse.json({ error: "No linked vendor store for this user" }, { status: 404 });
    }
    const productId = String(body.productId ?? "");
    const stockTotal = Number(body.stockTotal ?? 0);
    const priceNaira = Number(body.priceNaira ?? 0);
    const primaryImageUrl = String(body.primaryImageUrl ?? "");

    const result = await prisma.product.updateMany({
      where: { id: productId, vendorId: linkedVendor.id },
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
      targetUserId: user.id,
      action: "IMPERSONATED_PRODUCT_FIX",
      ipAddress: auth.ipAddress,
      metadata: { productId, stockTotal, priceNaira, primaryImageUrl },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "UPDATE_WEBHOOK_SETTINGS") {
    const whatsappPhoneId = body.whatsappPhoneId ? String(body.whatsappPhoneId) : null;
    const wabaId = body.wabaId ? String(body.wabaId) : null;
    const copilotMode = (body.copilotMode ?? "FULL_AUTO") as CopilotMode;
    const copilotIdleSeconds = Number(body.copilotIdleSeconds ?? 60);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        whatsappPhoneId,
        wabaId,
        whatsappStatus: whatsappPhoneId ? "CONNECTED" : "PENDING_SETUP",
      },
    });
    await prisma.users.updateMany({
      where: { userId: user.id },
      data: { whatsappStatus: whatsappPhoneId ? "CONNECTED" : "PENDING_SETUP" },
    });

    if (linkedVendor) {
      await prisma.vendor.update({
        where: { id: linkedVendor.id },
        data: {
          whatsappPhoneId,
          wabaId,
          copilotMode,
          copilotIdleSeconds,
          updatedAt: new Date(),
        },
      });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: user.id,
      action: "IMPERSONATED_WEBHOOK_FIX",
      ipAddress: auth.ipAddress,
      metadata: { whatsappPhoneId, wabaId, copilotMode, copilotIdleSeconds },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "UPDATE_ORDER_STATUS") {
    if (!linkedVendor) {
      return NextResponse.json({ error: "No linked vendor store for this user" }, { status: 404 });
    }
    const orderId = String(body.orderId ?? "");
    const status = String(body.status ?? "PAID") as OrderStatus;

    const result = await prisma.order.updateMany({
      where: { id: orderId, vendorId: linkedVendor.id },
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
      targetUserId: user.id,
      action: "IMPERSONATED_ORDER_FIX",
      ipAddress: auth.ipAddress,
      metadata: { orderId, status },
    });

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
