import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const tierFilter = (req.nextUrl.searchParams.get("tier") ?? "").trim();
  const statusFilter = (req.nextUrl.searchParams.get("status") ?? "").trim();

  const [subscribers, conversions, agg] = await Promise.all([
    prisma.user.findMany({
      where: {
        role: { in: ["VENDOR", "DROPSHIPPER", "HYBRID"] },
        ...(tierFilter ? { subscriptionTier: tierFilter } : {}),
        ...(statusFilter
          ? { subscriptionStatus: statusFilter }
          : { subscriptionStatus: { not: "FREE" } }),
      },
      orderBy: { subscriptionRenewsAt: "asc" },
      select: {
        id: true,
        fullName: true,
        businessName: true,
        email: true,
        role: true,
        subscriptionTier: true,
        subscriptionStatus: true,
        subscriptionPaidNgnKobo: true,
        subscriptionFxRate: true,
        subscriptionRenewsAt: true,
      },
    }),
    prisma.treasuryConversion.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.treasuryConversion.aggregate({
      _sum: { ngnAmountKobo: true, usdtAmount: true },
      _count: { id: true },
    }),
  ]);

  const totalSubNgnKobo = subscribers.reduce(
    (acc, s) => acc + (s.subscriptionPaidNgnKobo ?? 0n),
    0n
  );

  return NextResponse.json(
    serializeBigInt({
      summary: {
        activeSubscribers: subscribers.filter((s) => s.subscriptionStatus === "ACTIVE")
          .length,
        expiringSubscribers: subscribers.filter(
          (s) => s.subscriptionStatus === "EXPIRING"
        ).length,
        overdueSubscribers: subscribers.filter(
          (s) => s.subscriptionStatus === "OVERDUE"
        ).length,
        totalSubscriptionNgn: koboToNairaNumber(totalSubNgnKobo),
        totalSweptNgn: koboToNairaNumber(agg._sum.ngnAmountKobo ?? 0n),
        totalUsdtConverted: agg._sum.usdtAmount ?? 0,
        conversionCount: agg._count.id,
      },
      subscribers: subscribers.map((s) => ({
        ...s,
        paidNgnNaira: koboToNairaNumber(s.subscriptionPaidNgnKobo ?? 0n),
      })),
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
    metadata: { conversionId: created.id, provider, network, ngnAmountNaira, usdtAmount, fxRate, txHash },
  });

  return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
}
