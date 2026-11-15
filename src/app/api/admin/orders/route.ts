import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import type { OrderStatus, Prisma, SalesChannel } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const status = sp.get("status") as OrderStatus | null;
  const channel = sp.get("channel") as SalesChannel | null;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") ?? 20)));

  const where: Prisma.OrderWhereInput = {};
  if (status) where.status = status;
  if (channel) where.channel = channel;
  if (q) {
    where.OR = [
      { shortCode: { contains: q, mode: "insensitive" } },
      { paymentTransactionRef: { contains: q, mode: "insensitive" } },
      { Customer: { whatsappPhone: { contains: q, mode: "insensitive" } } },
      { Vendor: { businessName: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [total, rows, splitRule, webhookEvents] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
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
            role: true,
          },
        },
        Customer: {
          select: { id: true, name: true, whatsappPhone: true },
        },
        PaymentInvoice: {
          include: {
            PaymentTransaction: true,
          },
        },
        OrderItem: {
          select: {
            id: true,
            productNameSnap: true,
            quantity: true,
            unitPriceKobo: true,
            lineTotalKobo: true,
          },
        },
      },
    }),
    prisma.settlementSplitRule.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.webhookEventLog.findMany({
      orderBy: { receivedAt: "desc" },
      take: 100,
    }),
  ]);

  const webhookByOrderId = new Map(
    webhookEvents.filter((w) => w.orderId).map((w) => [w.orderId as string, w])
  );

  const supplierBps = BigInt(splitRule?.supplierShareBps ?? 8000);
  const resellerBps = BigInt(splitRule?.resellerShareBps ?? 1850);
  const platformBps = BigInt(splitRule?.platformFeeBps ?? 150);

  const orders = rows.map((order) => {
    const baseKobo = order.amountPaidKobo > 0n ? order.amountPaidKobo : order.totalAmountKobo;
    const vendorSplitKobo = order.vendorSplitKobo ?? (baseKobo * supplierBps) / 10000n;
    const resellerSplitKobo = order.resellerSplitKobo ?? (baseKobo * resellerBps) / 10000n;
    const platformFeeKobo = order.platformFeeKobo ?? (baseKobo * platformBps) / 10000n;
    const latestTx = order.PaymentInvoice.flatMap((inv) => inv.PaymentTransaction)[0] ?? null;
    const whEvent = webhookByOrderId.get(order.id) ?? null;

    return serializeBigInt({
      id: order.id,
      shortCode: order.shortCode,
      channel: order.channel,
      status: order.status,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      totalAmountNaira: koboToNairaNumber(order.totalAmountKobo),
      amountPaidNaira: koboToNairaNumber(order.amountPaidKobo),
      vendorSplitNaira: koboToNairaNumber(vendorSplitKobo),
      resellerSplitNaira: koboToNairaNumber(resellerSplitKobo),
      platformFeeNaira: koboToNairaNumber(platformFeeKobo),
      dropshipperName: order.dropshipperName ?? "Zee Closet Dropshipping (Mirrored)",
      vendor: order.Vendor,
      customer: order.Customer,
      items: order.OrderItem,
      gatewayRef:
        latestTx?.providerTransactionRef ??
        order.paymentTransactionRef ??
        order.PaymentInvoice[0]?.invoiceReference ??
        whEvent?.reference ??
        null,
      webhookStatus: whEvent?.status ?? (latestTx ? "PROCESSED" : "AWAITING_WEBHOOK"),
      webhookLog: latestTx
        ? {
            source: "PaymentTransaction",
            providerTransactionRef: latestTx.providerTransactionRef,
            paymentMethod: latestTx.paymentMethod,
            webhookSignatureValid: latestTx.webhookSignatureValid,
            serverVerifiedAt: latestTx.serverVerifiedAt,
            rawVerificationJson: latestTx.rawVerificationJson,
          }
        : whEvent
        ? {
            source: "WebhookEventLog",
            provider: whEvent.provider,
            eventType: whEvent.eventType,
            status: whEvent.status,
            signatureValid: whEvent.signatureValid,
            errorMessage: whEvent.errorMessage,
            receivedAt: whEvent.receivedAt,
            payload: whEvent.payload,
          }
        : null,
    });
  });

  return NextResponse.json({
    orders,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}
