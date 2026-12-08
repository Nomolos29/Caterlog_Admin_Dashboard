import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import { initiateMonnifyDisbursement } from "@/lib/integrations/monnify";
import { notifyVendor } from "@/lib/platform-user";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const status = (sp.get("status") ?? "").trim();
  const q = (sp.get("q") ?? "").trim();
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(10, Number(sp.get("pageSize") ?? 30)));

  const where = {
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" as const } },
            { accountNumber: { contains: q, mode: "insensitive" as const } },
            { bankName: { contains: q, mode: "insensitive" as const } },
            { Vendor: { businessName: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [payouts, totalFiltered, agg] = await Promise.all([
    prisma.payoutWithdrawal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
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
    prisma.payoutWithdrawal.count({ where }),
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
      pagination: {
        page,
        pageSize,
        total: totalFiltered,
        totalPages: Math.max(1, Math.ceil(totalFiltered / pageSize)),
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

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const payoutId = String(body.payoutId ?? "");
  const action = String(body.action ?? "").toUpperCase();
  const reason = String(body.reason ?? "").trim() || `Payout ${action}`;

  if (!payoutId) {
    return NextResponse.json({ error: "payoutId is required" }, { status: 400 });
  }

  const [payout, settings] = await Promise.all([
    prisma.payoutWithdrawal.findUnique({
      where: { id: payoutId },
      include: { Vendor: true },
    }),
    prisma.platformSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    }),
  ]);

  if (!payout) {
    return NextResponse.json({ error: "Payout not found" }, { status: 404 });
  }

  if (action === "RETRY_PAYOUT") {
    if (settings.pausePayouts) {
      return NextResponse.json(
        { error: "Payouts Kill-Switch is enabled in Platform Settings." },
        { status: 409 }
      );
    }

    const bankCode = payout.bankCode || payout.Vendor.settlementBankCode || "";
    if (!bankCode) {
      return NextResponse.json(
        { error: "No destination bank code found on payout or vendor profile." },
        { status: 400 }
      );
    }

    const retryRef = `${payout.reference}-R${Date.now().toString().slice(-4)}`;
    const disb = await initiateMonnifyDisbursement({
      amountNaira: koboToNairaNumber(payout.netAmountKobo),
      reference: retryRef,
      narration: `Caterlog Payout Retry ${payout.reference}`,
      destinationBankCode: bankCode,
      destinationAccountNumber: payout.accountNumber,
    });

    const newStatus = disb.ok ? disb.status || "DISPATCHED" : disb.configured ? "FAILED" : "PENDING_GATEWAY";

    await prisma.payoutWithdrawal.update({
      where: { id: payout.id },
      data: {
        status: newStatus,
        ...(disb.ok ? { settledAt: new Date() } : {}),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "PAYOUT_RETRY",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        payoutId: payout.id,
        reference: payout.reference,
        retryRef,
        newStatus,
        configured: disb.configured,
        error: disb.error ?? null,
      },
    });

    return NextResponse.json({
      ok: true,
      status: newStatus,
      message: disb.ok
        ? `Monnify retry dispatched (${retryRef}).`
        : disb.error || "Retry recorded in ledger.",
    });
  }

  if (action === "HOLD_PAYOUT" || action === "CANCEL_PAYOUT" || action === "MARK_SETTLED") {
    const statusMap: Record<string, string> = {
      HOLD_PAYOUT: "ON_HOLD",
      CANCEL_PAYOUT: "CANCELLED",
      MARK_SETTLED: "SETTLED",
    };
    const nextStatus = statusMap[action];

    await prisma.payoutWithdrawal.update({
      where: { id: payout.id },
      data: {
        status: nextStatus,
        ...(nextStatus === "SETTLED" ? { settledAt: new Date() } : {}),
      },
    });

    await notifyVendor({
      vendorId: payout.vendorId,
      category: "PAYOUTS",
      title: `Payout ${payout.reference} ${nextStatus}`,
      message: `Your withdrawal of ₦${koboToNairaNumber(payout.netAmountKobo).toLocaleString()} is now ${nextStatus}. ${reason}`,
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      action: `PAYOUT_${nextStatus}`,
      reason,
      ipAddress: auth.ipAddress,
      metadata: { payoutId: payout.id, reference: payout.reference, previousStatus: payout.status },
    });

    return NextResponse.json({ ok: true, status: nextStatus });
  }

  return NextResponse.json({ error: "Unsupported payout action" }, { status: 400 });
}
