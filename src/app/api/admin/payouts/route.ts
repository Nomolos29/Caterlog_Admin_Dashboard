import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const status = (req.nextUrl.searchParams.get("status") ?? "").trim();

  const [payouts, agg] = await Promise.all([
    prisma.payoutWithdrawal.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        Vendor: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            monnifySubAccountCode: true,
          },
        },
      },
    }),
    prisma.payoutWithdrawal.aggregate({
      _sum: { amountKobo: true, feeKobo: true, netAmountKobo: true },
      _count: { id: true },
    }),
  ]);

  return NextResponse.json(
    serializeBigInt({
      summary: {
        totalCount: agg._count.id,
        totalAmountNaira: koboToNairaNumber(agg._sum.amountKobo ?? 0n),
        totalFeesNaira: koboToNairaNumber(agg._sum.feeKobo ?? 0n),
        totalNetNaira: koboToNairaNumber(agg._sum.netAmountKobo ?? 0n),
      },
      payouts: payouts.map((p) => ({
        ...p,
        amountNaira: koboToNairaNumber(p.amountKobo),
        feeNaira: koboToNairaNumber(p.feeKobo),
        netAmountNaira: koboToNairaNumber(p.netAmountKobo),
      })),
    })
  );
}
