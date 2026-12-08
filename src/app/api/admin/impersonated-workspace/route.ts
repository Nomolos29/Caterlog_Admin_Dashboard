import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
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
import type { CopilotMode, DiscountType, OrderStatus } from "@prisma/client";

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
          Product: { orderBy: { createdAt: "desc" }, take: 50 },
          Order: {
            orderBy: { createdAt: "desc" },
            take: 30,
            include: { Customer: { select: { name: true, whatsappPhone: true } } },
          },
          ShippingZone: { orderBy: { code: "asc" } },
          Discount: { orderBy: { startsAt: "desc" } },
          PaymentLink: { orderBy: { createdAt: "desc" }, take: 25 },
          TeamMember: { orderBy: { invitedAt: "desc" } },
          Customer: { orderBy: { lifetimeSpendKobo: "desc" }, take: 30 },
          ChatSession: { orderBy: { updatedAt: "desc" }, take: 25 },
          MarketBoostListing: true,
          ResellerCatalogMirror: { select: { mirroredProductSkus: true, supplierId: true } },
        },
      })
    : null;

  const mirroredListings = vendor
    ? await prisma.resellerProductListing.findMany({
        where: {
          OR: [
            { resellerVendorId: vendor.id },
            { resellerUserId: target.id },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      })
    : [];

  // Collect all mirrored SKUs so we never allow editing supplier-owned inventory
  const mirroredSkuSet = new Set<string>(mirroredListings.map((m) => m.skuCode));
  if (vendor?.ResellerCatalogMirror) {
    for (const mirror of vendor.ResellerCatalogMirror) {
      if (Array.isArray(mirror.mirroredProductSkus)) {
        for (const sku of mirror.mirroredProductSkus) {
          if (typeof sku === "string") mirroredSkuSet.add(sku);
        }
      }
    }
  }

  // Derive strict role & subscription-tier capabilities
  const isResellerOnly = target.role === "DROPSHIPPER";
  const isVendorOrHybrid = target.role === "VENDOR" || target.role === "HYBRID";
  const planStr = (vendor?.MarketBoostListing?.subscriptionPlan ?? "").toUpperCase();
  const hasMarketBoostTier =
    isVendorOrHybrid &&
    (planStr.includes("GROWTH") ||
      planStr.includes("PRO") ||
      planStr.includes("CONCIERGE") ||
      Boolean(vendor?.MarketBoostListing));

  const capabilities = {
    role: target.role,
    subscriptionPlan: vendor?.MarketBoostListing?.subscriptionPlan ?? (isResellerOnly ? "RESELLER_5" : "STANDARD_10"),
    canManageMasterProducts: isVendorOrHybrid,
    canEditMirroredStock: false, // NEVER allowed — supplier owns mirrored inventory
    canEditMirroredMarkup: isResellerOnly || target.role === "HYBRID" || mirroredListings.length > 0,
    canManageShippingZones: isVendorOrHybrid,
    canManageMarketBoost: hasMarketBoostTier,
    canManageTeam: isVendorOrHybrid,
    canManagePaymentLinks: true,
    canManageDiscounts: true,
    canManageWhatsappBot: true,
  };

  return NextResponse.json(
    serializeBigInt({
      adminRole: auth.session.role,
      capabilities,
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
        whatsappStatus:
          vendor?.whatsappStatus ??
          (target.whatsappPhoneId ? "CONNECTED" : "DISCONNECTED"),
        monnifyAccountRef: vendor?.monnifySubAccountCode ?? null,
        kycStatus: vendor?.verificationStatus ?? "UNVERIFIED",
        trustLevel: target.trustLevel,
      },
      vendor: vendor
        ? {
            id: vendor.id,
            slug: vendor.slug,
            businessName: vendor.businessName,
            baseCity: vendor.baseCity,
            baseState: vendor.baseState,
            whatsappPhone: vendor.whatsappPhone,
            instagramHandle: vendor.instagramHandle,
            cacNumber: vendor.cacNumber,
            tinNumber: vendor.tinNumber,
            settlementBankName: vendor.settlementBankName,
            settlementAccountNum: vendor.settlementAccountNum,
            settlementAccountName: vendor.settlementAccountName,
            monnifySubAccountCode: vendor.monnifySubAccountCode,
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
              category: p.category,
              description: p.description,
              priceNaira: koboToNairaNumber(p.basePriceKobo),
              stockTotal: p.stockTotal,
              stockReserved: p.stockReserved,
              primaryImageUrl: p.primaryImageUrl,
              isActive: p.isActive,
              isMirrored: isResellerOnly || mirroredSkuSet.has(p.skuCode),
            })),
            mirroredListings: mirroredListings.map((m) => ({
              id: m.id,
              skuCode: m.skuCode,
              productName: m.productName,
              vendorCostNaira: koboToNairaNumber(m.vendorCostKobo),
              resellerPriceNaira: koboToNairaNumber(m.resellerPriceKobo),
              markupNaira: koboToNairaNumber(m.markupKobo),
              isActive: m.isActive,
            })),
            orders: vendor.Order.map((o) => ({
              id: o.id,
              shortCode: o.shortCode,
              status: o.status,
              escrowStatus: o.escrowStatus,
              channel: o.channel,
              totalNaira: koboToNairaNumber(o.totalAmountKobo),
              deliveryAddress: o.deliveryAddress,
              courierProvider: o.courierProvider,
              waybillNumber: o.waybillNumber,
              riderName: o.riderName,
              riderPhone: o.riderPhone,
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
              value: d.type === "FLAT_KOBO" ? koboToNairaNumber(d.value) : Number(d.value),
              usedCount: d.usedCount,
              maxUses: d.maxUses,
              isActive: d.isActive,
            })),
            paymentLinks: vendor.PaymentLink.map((l) => ({
              id: l.id,
              slug: l.slug,
              description: l.description,
              customerName: l.customerName,
              customerPhone: l.customerPhone,
              amountNaira: koboToNairaNumber(l.amountKobo),
              checkoutUrl: l.checkoutUrl,
              isActive: l.isActive,
              timesUsed: l.timesUsed,
            })),
            chatSessions: vendor.ChatSession.map((c) => ({
              id: c.id,
              buyerWhatsappPhone: c.buyerWhatsappPhone,
              buyerName: c.buyerName,
              conversationState: c.conversationState,
              copilotPaused: c.copilotPaused,
              assistanceInquiry: c.assistanceInquiry,
              assistanceRequestedAt: c.assistanceRequestedAt,
              updatedAt: c.updatedAt,
            })),
            customers: vendor.Customer.map((cu) => ({
              id: cu.id,
              name: cu.name,
              whatsappPhone: cu.whatsappPhone,
              defaultAddress: cu.defaultAddress,
              totalOrdersCount: cu.totalOrdersCount,
              lifetimeSpendNaira: koboToNairaNumber(cu.lifetimeSpendKobo),
            })),
            teamMembers: vendor.TeamMember,
            marketBoost: vendor.MarketBoostListing
              ? {
                  id: vendor.MarketBoostListing.id,
                  isPublished: vendor.MarketBoostListing.isPublished,
                  category: vendor.MarketBoostListing.category,
                  description: vendor.MarketBoostListing.description,
                  moq: vendor.MarketBoostListing.moq,
                  startingPriceNaira: koboToNairaNumber(
                    vendor.MarketBoostListing.startingPriceKobo
                  ),
                  allowInterstate: vendor.MarketBoostListing.allowInterstate,
                  subscriptionPlan: vendor.MarketBoostListing.subscriptionPlan,
                }
              : null,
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
  const action = String(body.action ?? "").toUpperCase();

  // 1. STORE PROFILE SETTINGS
  if (action === "UPDATE_STORE_PROFILE") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const businessName = String(body.businessName ?? "").trim();
    if (!businessName) {
      return NextResponse.json({ error: "Business name is required" }, { status: 400 });
    }

    await prisma.vendor.update({
      where: { id: target.vendorId },
      data: {
        businessName,
        baseCity: body.baseCity ? String(body.baseCity).trim() : null,
        baseState: body.baseState ? String(body.baseState).trim() : null,
        instagramHandle: body.instagramHandle ? String(body.instagramHandle).trim() : null,
        cacNumber: body.cacNumber ? String(body.cacNumber).trim() : null,
        tinNumber: body.tinNumber ? String(body.tinNumber).trim() : null,
        reservationTtlMinutes: Math.max(5, Number(body.reservationTtlMinutes ?? 15)),
        updatedAt: new Date(),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_STORE_PROFILE_UPDATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, businessName },
    });
    return NextResponse.json({ ok: true, message: "Store profile updated." });
  }

  // 2. PRODUCTS: CREATE / UPDATE / TOGGLE / DELETE (Enforces Reseller & Mirrored Inventory Guards)
  if (action === "CREATE_PRODUCT") {
    if (target.role === "DROPSHIPPER") {
      return NextResponse.json(
        { error: "Reseller/Dropshipper accounts cannot create master inventory products." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const name = String(body.name ?? "").trim();
    const skuCode =
      String(body.skuCode ?? "").trim().toUpperCase() ||
      `SKU-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const priceNaira = Number(body.priceNaira ?? 0);
    const stockTotal = Math.max(0, Math.round(Number(body.stockTotal ?? 1)));
    const category = body.category ? String(body.category).trim() : null;
    const primaryImageUrl =
      String(body.primaryImageUrl ?? "").trim() ||
      "https://placehold.co/600x600/png?text=Caterlog+Product";

    if (!name || priceNaira <= 0) {
      return NextResponse.json(
        { error: "Product name and price (> ₦0) are required" },
        { status: 400 }
      );
    }

    const created = await prisma.product.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        skuCode,
        name,
        category,
        description: body.description ? String(body.description).trim() : null,
        basePriceKobo: BigInt(Math.round(priceNaira * 100)),
        stockTotal,
        primaryImageUrl,
        isActive: true,
        updatedAt: new Date(),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_PRODUCT_CREATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, productId: created.id, skuCode, name, priceNaira },
    });
    return NextResponse.json({ ok: true, productId: created.id, message: "Product added to catalog." });
  }

  if (action === "UPDATE_PRODUCT") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store for this user" }, { status: 404 });
    }
    const productId = String(body.productId ?? "");
    const existingProd = await prisma.product.findFirst({
      where: { id: productId, vendorId: target.vendorId },
    });
    if (!existingProd) {
      return NextResponse.json(
        { error: "Product not found for impersonated vendor" },
        { status: 404 }
      );
    }

    // Check if this product is mirrored or belongs to a Reseller-only account
    const mirroredMatch = await prisma.resellerProductListing.findFirst({
      where: {
        OR: [{ resellerVendorId: target.vendorId }, { resellerUserId: target.id }],
        skuCode: existingProd.skuCode,
      },
    });
    const isMirrored = target.role === "DROPSHIPPER" || Boolean(mirroredMatch);

    const requestedStock = Number(body.stockTotal ?? existingProd.stockTotal);
    if (isMirrored && requestedStock !== existingProd.stockTotal) {
      return NextResponse.json(
        {
          error:
            "Inventory stock cannot be modified on mirrored dropship products — only the primary supplier controls stock.",
        },
        { status: 403 }
      );
    }

    const stockTotal = isMirrored ? existingProd.stockTotal : requestedStock;
    const priceNaira = Number(body.priceNaira ?? 0);
    const primaryImageUrl = String(body.primaryImageUrl ?? "");
    const name = body.name ? String(body.name).trim() : undefined;
    const isActive = typeof body.isActive === "boolean" ? body.isActive : undefined;

    await prisma.product.update({
      where: { id: existingProd.id },
      data: {
        ...(name && !isMirrored ? { name } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
        stockTotal,
        basePriceKobo: BigInt(Math.round(priceNaira * 100)),
        ...(primaryImageUrl && !isMirrored ? { primaryImageUrl } : {}),
        updatedAt: new Date(),
      },
    });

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
        isActive,
        isMirrored,
      },
    });
    return NextResponse.json({
      ok: true,
      message: isMirrored
        ? "Mirrored product resale price/status updated (supplier stock untouched)."
        : "Product updated.",
    });
  }

  if (action === "UPDATE_MIRRORED_LISTING") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked store" }, { status: 404 });
    }
    const listingId = String(body.listingId ?? "");
    const listing = await prisma.resellerProductListing.findFirst({
      where: {
        id: listingId,
        OR: [{ resellerVendorId: target.vendorId }, { resellerUserId: target.id }],
      },
    });
    if (!listing) {
      return NextResponse.json({ error: "Mirrored listing not found" }, { status: 404 });
    }
    const resellerPriceNaira = Number(body.resellerPriceNaira ?? 0);
    const resellerPriceKobo = BigInt(Math.round(resellerPriceNaira * 100));
    if (resellerPriceKobo < listing.vendorCostKobo) {
      return NextResponse.json(
        { error: "Resale price cannot be lower than the supplier's wholesale cost." },
        { status: 400 }
      );
    }
    await prisma.resellerProductListing.update({
      where: { id: listing.id },
      data: {
        resellerPriceKobo,
        markupKobo: resellerPriceKobo - listing.vendorCostKobo,
        isActive: typeof body.isActive === "boolean" ? body.isActive : listing.isActive,
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_MIRRORED_PRICE_UPDATED",
      ipAddress: auth.ipAddress,
      metadata: { listingId, resellerPriceNaira, isActive: body.isActive },
    });
    return NextResponse.json({
      ok: true,
      message: "Mirrored listing resale price/status updated (supplier inventory read-only).",
    });
  }

  if (action === "DELETE_PRODUCT") {
    if (target.role === "DROPSHIPPER") {
      return NextResponse.json(
        { error: "Reseller accounts cannot delete master inventory products." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const productId = String(body.productId ?? "");
    const orderUse = await prisma.orderItem.count({ where: { productId } });
    if (orderUse > 0) {
      await prisma.product.updateMany({
        where: { id: productId, vendorId: target.vendorId },
        data: { isActive: false, updatedAt: new Date() },
      });
      return NextResponse.json({
        ok: true,
        message: "Product has past orders — deactivated instead of hard-deleted.",
      });
    }
    await prisma.product.deleteMany({
      where: { id: productId, vendorId: target.vendorId },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_PRODUCT_DELETED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, productId },
    });
    return NextResponse.json({ ok: true, message: "Product removed." });
  }

  // 3. WHATSAPP BOT & LIVE CHAT SESSIONS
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
      metadata: { vendorId: target.vendorId, whatsappPhoneId, wabaId, copilotMode, copilotIdleSeconds },
    });
    return NextResponse.json({ ok: true, message: "WhatsApp & Co-Pilot settings saved." });
  }

  if (action === "RESET_CHAT_SESSION") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const chatSessionId = String(body.chatSessionId ?? "");
    const copilotPaused = Boolean(body.copilotPaused);
    await prisma.chatSession.updateMany({
      where: { id: chatSessionId, vendorId: target.vendorId },
      data: {
        conversationState: "IDLE",
        copilotPaused,
        assistanceInquiry: null,
        assistanceRequestedAt: null,
        updatedAt: new Date(),
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_CHAT_SESSION_RESET",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, chatSessionId, copilotPaused },
    });
    return NextResponse.json({ ok: true, message: "Buyer chat session reset to IDLE." });
  }

  // 4. ORDERS & FULFILLMENT SUPPORT
  if (action === "UPDATE_ORDER_STATUS") {
    if (auth.session.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can override order statuses." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const orderId = String(body.orderId ?? "");
    const status = String(body.status ?? "PAID") as OrderStatus;

    const result = await prisma.order.updateMany({
      where: { id: orderId, vendorId: target.vendorId },
      data: { status, updatedAt: new Date() },
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      orderId,
      action: "IMPERSONATED_ORDER_FIX",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, orderId, status },
    });
    return NextResponse.json({ ok: true, message: `Order updated to ${status}.` });
  }

  if (action === "UPDATE_ORDER_LOGISTICS") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const orderId = String(body.orderId ?? "");
    await prisma.order.updateMany({
      where: { id: orderId, vendorId: target.vendorId },
      data: {
        deliveryAddress: body.deliveryAddress ? String(body.deliveryAddress).trim() : undefined,
        courierProvider: body.courierProvider ? String(body.courierProvider).trim() : null,
        waybillNumber: body.waybillNumber ? String(body.waybillNumber).trim() : null,
        riderName: body.riderName ? String(body.riderName).trim() : null,
        riderPhone: body.riderPhone ? String(body.riderPhone).trim() : null,
        updatedAt: new Date(),
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      orderId,
      action: "IMPERSONATED_ORDER_LOGISTICS_FIX",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, orderId, waybillNumber: body.waybillNumber },
    });
    return NextResponse.json({ ok: true, message: "Order delivery & rider details updated." });
  }

  // 5. SHIPPING ZONES: CREATE / TOGGLE (Vendors & Hybrid only)
  if (action === "CREATE_SHIPPING_ZONE") {
    if (target.role === "DROPSHIPPER") {
      return NextResponse.json(
        { error: "Reseller accounts do not manage supplier shipping zones." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const name = String(body.name ?? "").trim();
    const feeNaira = Number(body.feeNaira ?? 0);
    const estimatedDays = body.estimatedDays ? String(body.estimatedDays).trim() : "1-2 days";
    if (!name || feeNaira < 0) {
      return NextResponse.json({ error: "Zone name and valid fee are required" }, { status: 400 });
    }
    const maxZone = await prisma.shippingZone.aggregate({
      where: { vendorId: target.vendorId },
      _max: { code: true },
    });
    await prisma.shippingZone.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        code: (maxZone._max.code ?? 0) + 1,
        name,
        feeKobo: BigInt(Math.round(feeNaira * 100)),
        estimatedDays,
        isActive: true,
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_SHIPPING_ZONE_CREATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, name, feeNaira },
    });
    return NextResponse.json({ ok: true, message: "Shipping zone added." });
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
    return NextResponse.json({ ok: true });
  }

  // 6. DISCOUNTS: CREATE / TOGGLE
  if (action === "CREATE_DISCOUNT") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const code = String(body.code ?? "").trim().toUpperCase();
    const type = (body.type === "FLAT_KOBO" ? "FLAT_KOBO" : "PERCENTAGE") as DiscountType;
    const rawVal = Number(body.value ?? 0);
    if (!code || rawVal <= 0) {
      return NextResponse.json({ error: "Code and value (> 0) are required" }, { status: 400 });
    }
    const valueBigInt =
      type === "FLAT_KOBO" ? BigInt(Math.round(rawVal * 100)) : BigInt(Math.round(rawVal));
    await prisma.discount.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        code,
        type,
        value: valueBigInt,
        maxUses: body.maxUses ? Number(body.maxUses) : null,
        isActive: true,
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_DISCOUNT_CREATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, code, type, rawVal },
    });
    return NextResponse.json({ ok: true, message: `Promo code ${code} created.` });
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
    return NextResponse.json({ ok: true });
  }

  // 7. PAYMENT LINKS: CREATE / TOGGLE
  if (action === "CREATE_PAYMENT_LINK") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const description = String(body.description ?? "").trim();
    const amountNaira = Number(body.amountNaira ?? 0);
    if (!description || amountNaira <= 0) {
      return NextResponse.json({ error: "Description and amount (> ₦0) are required" }, { status: 400 });
    }
    const slug = `pay-${crypto.randomBytes(4).toString("hex")}`;
    await prisma.paymentLink.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        slug,
        description,
        customerName: body.customerName ? String(body.customerName).trim() : null,
        customerPhone: body.customerPhone ? String(body.customerPhone).trim() : null,
        amountKobo: BigInt(Math.round(amountNaira * 100)),
        checkoutUrl: `https://caterlog.com/pay/${slug}`,
        isActive: true,
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_PAYMENT_LINK_CREATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, slug, amountNaira },
    });
    return NextResponse.json({ ok: true, message: `Payment link /pay/${slug} created.` });
  }

  if (action === "TOGGLE_PAYMENT_LINK") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    await prisma.paymentLink.updateMany({
      where: { id: String(body.linkId ?? ""), vendorId: target.vendorId },
      data: { isActive: Boolean(body.isActive) },
    });
    return NextResponse.json({ ok: true });
  }

  // 8. MARKET BOOST WHOLESALE PROFILE (Vendors & Hybrid only)
  if (action === "UPSERT_MARKET_BOOST") {
    if (target.role === "DROPSHIPPER") {
      return NextResponse.json(
        { error: "Reseller accounts cannot publish to the Market Boost wholesale supplier pool." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const vendor = await prisma.vendor.findUnique({ where: { id: target.vendorId } });
    if (!vendor) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });

    await prisma.marketBoostListing.upsert({
      where: { vendorId: target.vendorId },
      update: {
        isPublished: Boolean(body.isPublished),
        category: String(body.category ?? "Fashion & Footwear"),
        description: body.description ? String(body.description) : null,
        moq: String(body.moq ?? "1 unit"),
        startingPriceKobo: BigInt(Math.round(Number(body.startingPriceNaira ?? 3000) * 100)),
        allowInterstate: Boolean(body.allowInterstate),
        updatedAt: new Date(),
      },
      create: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        businessName: vendor.businessName,
        isPublished: Boolean(body.isPublished),
        category: String(body.category ?? "Fashion & Footwear"),
        description: body.description ? String(body.description) : null,
        moq: String(body.moq ?? "1 unit"),
        startingPriceKobo: BigInt(Math.round(Number(body.startingPriceNaira ?? 3000) * 100)),
        allowInterstate: Boolean(body.allowInterstate),
        updatedAt: new Date(),
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_MARKET_BOOST_UPDATED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, isPublished: Boolean(body.isPublished) },
    });
    return NextResponse.json({ ok: true, message: "Market Boost wholesale listing updated." });
  }

  // 9. TEAM MEMBERS: ADD / REMOVE (Vendors & Hybrid only)
  if (action === "ADD_TEAM_MEMBER") {
    if (target.role === "DROPSHIPPER") {
      return NextResponse.json(
        { error: "Store team members are only available on Vendor and Hybrid accounts." },
        { status: 403 }
      );
    }
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
    }
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "Store Attendant").trim();
    if (!name || !email) {
      return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
    }
    await prisma.teamMember.create({
      data: {
        id: crypto.randomUUID(),
        vendorId: target.vendorId,
        name,
        email,
        phone: body.phone ? String(body.phone).trim() : null,
        role,
        canManageOrders: true,
        canManageInventory: true,
        canViewPayouts: Boolean(body.canViewPayouts),
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: target.legacyUserId,
      action: "IMPERSONATED_TEAM_MEMBER_ADDED",
      ipAddress: auth.ipAddress,
      metadata: { vendorId: target.vendorId, email, role },
    });
    return NextResponse.json({ ok: true, message: `Team member ${name} added.` });
  }

  if (action === "REMOVE_TEAM_MEMBER") {
    if (!target.vendorId) {
      return NextResponse.json({ error: "No linked vendor store" }, { status: 404 });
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
    return NextResponse.json({ ok: true, message: "Team member removed." });
  }

  // 10. STORE PAUSE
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

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
