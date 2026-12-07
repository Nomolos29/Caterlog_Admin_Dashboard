import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [products, resellerListings, marketBoostListings] = await Promise.all([
    prisma.product.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        Vendor: { select: { id: true, businessName: true, slug: true } },
      },
    }),
    prisma.resellerProductListing.findMany({
      orderBy: { createdAt: "desc" },
    }),
    prisma.marketBoostListing.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        Vendor: { select: { id: true, businessName: true, slug: true, whatsappPhone: true } },
      },
    }),
  ]);

  return NextResponse.json(
    serializeBigInt({
      products: products.map((p) => ({
        id: p.id,
        skuCode: p.skuCode,
        name: p.name,
        category: p.category,
        priceNaira: koboToNairaNumber(p.basePriceKobo),
        stockTotal: p.stockTotal,
        stockReserved: p.stockReserved,
        isActive: p.isActive,
        primaryImageUrl: p.primaryImageUrl,
        vendor: p.Vendor,
      })),
      resellerListings: resellerListings.map((r) => ({
        id: r.id,
        skuCode: r.skuCode,
        productName: r.productName,
        vendorCostNaira: koboToNairaNumber(r.vendorCostKobo),
        resellerPriceNaira: koboToNairaNumber(r.resellerPriceKobo),
        markupNaira: koboToNairaNumber(r.markupKobo),
        isActive: r.isActive,
        createdAt: r.createdAt,
      })),
      marketBoostListings: marketBoostListings.map((m) => ({
        id: m.id,
        businessName: m.businessName,
        category: m.category,
        baseState: m.baseState,
        baseCity: m.baseCity,
        shippingScope: m.shippingScope,
        allowInterstate: m.allowInterstate,
        subscriptionPlan: m.subscriptionPlan,
        isPublished: m.isPublished,
        startingPriceNaira: koboToNairaNumber(m.startingPriceKobo),
        moq: m.moq,
        vendor: m.Vendor,
      })),
    })
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const target = String(body.target ?? "");
  const id = String(body.id ?? "");
  const active = Boolean(body.active);

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  if (target === "PRODUCT") {
    await prisma.product.update({
      where: { id },
      data: { isActive: active, updatedAt: new Date() },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      action: active ? "PRODUCT_RESTORED" : "PRODUCT_PAUSED",
      reason: `Catalog moderation on product ${id}`,
      ipAddress: auth.ipAddress,
      metadata: { productId: id, isActive: active },
    });
    return NextResponse.json({ ok: true });
  }

  if (target === "MARKET_BOOST") {
    await prisma.marketBoostListing.update({
      where: { id },
      data: { isPublished: active, updatedAt: new Date() },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      action: active ? "MARKET_BOOST_PUBLISHED" : "MARKET_BOOST_SUSPENDED",
      reason: `Market Boost moderation on listing ${id}`,
      ipAddress: auth.ipAddress,
      metadata: { listingId: id, isPublished: active },
    });
    return NextResponse.json({ ok: true });
  }

  if (target === "RESELLER_LISTING") {
    await prisma.resellerProductListing.update({
      where: { id },
      data: { isActive: active },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      action: active ? "RESELLER_LISTING_RESTORED" : "RESELLER_LISTING_PAUSED",
      reason: `Reseller listing moderation on ${id}`,
      ipAddress: auth.ipAddress,
      metadata: { resellerListingId: id, isActive: active },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported moderation target" }, { status: 400 });
}
