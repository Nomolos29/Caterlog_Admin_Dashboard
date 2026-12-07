import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import { normalizeSubscriptionTier, normalizeVendorRole } from "@/lib/tier-mapper";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const tierFilter = (req.nextUrl.searchParams.get("tier") ?? "").trim();

  const [marketBoosts, accountUsers, conversions, agg, settings] =
    await Promise.all([
      prisma.marketBoostListing.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          Vendor: {
            select: {
              id: true,
              businessName: true,
              slug: true,
              role: true,
            },
          },
        },
      }),
      prisma.accountUser.findMany({
        select: { id: true, email: true, fullName: true, primaryVendorId: true },
      }),
      prisma.treasuryConversion.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.treasuryConversion.aggregate({
        _sum: { ngnAmountKobo: true, usdtAmount: true },
        _count: { id: true },
      }),
      prisma.platformSetting.findUnique({ where: { id: "default" } }),
    ]);

  const ownerByVendor = new Map(
    accountUsers
      .filter((a) => a.primaryVendorId)
      .map((a) => [a.primaryVendorId as string, a])
  );

  const fx = settings?.ngnUsdtRate ?? 1620;
  const tierUsd: Record<string, number> = {
    RESELLER_5: settings?.resellerTierUsd ?? 5,
    STANDARD_10: settings?.standardTierUsd ?? 10,
    GROWTH_15: settings?.growthTierUsd ?? 15,
    PRO_CONCIERGE_20: settings?.proConciergeTierUsd ?? 20,
  };

  const allSubscribers = marketBoosts.map((mb) => {
    const owner = ownerByVendor.get(mb.vendorId);
    const normalizedTier = normalizeSubscriptionTier(mb.subscriptionPlan);
    const usd = normalizedTier ? tierUsd[normalizedTier] ?? 0 : 0;
    return {
      id: owner?.id ?? mb.vendorId,
      fullName: owner?.fullName ?? mb.businessName,
      businessName: mb.businessName,
      email: owner?.email ?? `${mb.Vendor.slug}@caterlog`,
      role: normalizeVendorRole(mb.Vendor.role),
      subscriptionTier: normalizedTier ?? mb.subscriptionPlan,
      subscriptionStatus: mb.isPublished ? "ACTIVE" : "PAUSED",
      paidNgnNaira: Math.round(usd * fx),
      subscriptionFxRate: fx,
      subscriptionRenewsAt: null,
    };
  });

  const subscribers = tierFilter
    ? allSubscribers.filter((s) => s.subscriptionTier === tierFilter)
    : allSubscribers;

  const totalSubNgn = subscribers.reduce((acc, s) => acc + s.paidNgnNaira, 0);

  return NextResponse.json(
    serializeBigInt({
      summary: {
        activeSubscribers: subscribers.filter((s) => s.subscriptionStatus === "ACTIVE")
          .length,
        expiringSubscribers: 0,
        overdueSubscribers: 0,
        totalSubscriptionNgn: totalSubNgn,
        totalSweptNgn: koboToNairaNumber(agg._sum.ngnAmountKobo ?? 0n),
        totalUsdtConverted: agg._sum.usdtAmount ?? 0,
        conversionCount: agg._count.id,
      },
      subscribers,
      conversions: conversions.map((c) => ({
        ...c,
        ngnAmountNaira: koboToNairaNumber(c.ngnAmountKobo),
      })),
    })
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const provider = String(body.provider ?? "YELLOW_CARD").toUpperCase();
  const network = String(body.network ?? "TRC20").toUpperCase();
  const ngnAmountNaira = Number(body.ngnAmountNaira ?? 0);
  const fxRate = Number(body.fxRate ?? 0);
  const usdtAmount =
    body.usdtAmount !== undefined && Number(body.usdtAmount) > 0
      ? Number(body.usdtAmount)
      : fxRate > 0
      ? Number((ngnAmountNaira / fxRate).toFixed(2))
      : 0;
  const txHash = body.txHash ? String(body.txHash).trim() : null;

  if (ngnAmountNaira <= 0 || fxRate <= 0 || usdtAmount <= 0) {
    return NextResponse.json(
      { error: "Valid NGN amount and FX rate are required" },
      { status: 400 }
    );
  }

  const created = await prisma.treasuryConversion.create({
    data: {
      provider,
      network,
      ngnAmountKobo: BigInt(Math.round(ngnAmountNaira * 100)),
      usdtAmount,
      fxRate,
      txHash,
      status: "SETTLED",
      recordedById: auth.session.userId,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    action: "TREASURY_USDT_CONVERSION_LOGGED",
    reason: `Swept ₦${ngnAmountNaira.toLocaleString()} -> $${usdtAmount} USDT via ${provider} (${network})`,
    ipAddress: auth.ipAddress,
    metadata: {
      conversionId: created.id,
      provider,
      network,
      ngnAmountNaira,
      usdtAmount,
      fxRate,
      txHash,
    },
  });

  return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
}
