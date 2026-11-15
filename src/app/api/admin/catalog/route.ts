import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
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
