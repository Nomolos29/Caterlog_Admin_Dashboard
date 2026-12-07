import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;

  const [order, auditLogs, webhooks] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: {
        Vendor: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            whatsappPhone: true,
            monnifySubAccountCode: true,
          },
        },
        Customer: true,
        ShippingZone: true,
        OrderItem: {
          include: {
            Product: { select: { skuCode: true, primaryImageUrl: true } },
          },
        },
        OrderRefund: { orderBy: { createdAt: "desc" } },
        PaymentInvoice: {
          include: { PaymentTransaction: true },
          orderBy: { createdAt: "desc" },
        },
        StockReservation: true,
      },
    }),
    prisma.adminAuditLog.findMany({
      where: { orderId: id },
      orderBy: { createdAt: "desc" },
      include: {
        admin: { select: { fullName: true, email: true, role: true } },
      },
    }),
    prisma.webhookEventLog.findMany({
      where: { orderId: id },
      orderBy: { receivedAt: "desc" },
    }),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  return NextResponse.json(
    serializeBigInt({
      order: {
        ...order,
        subtotalNaira: koboToNairaNumber(order.subtotalKobo),
        shippingFeeNaira: koboToNairaNumber(order.shippingFeeKobo),
        discountAmountNaira: koboToNairaNumber(order.discountAmountKobo),
        totalAmountNaira: koboToNairaNumber(order.totalAmountKobo),
        amountPaidNaira: koboToNairaNumber(order.amountPaidKobo),
        refundedAmountNaira: koboToNairaNumber(order.refundedAmountKobo ?? 0n),
        items: order.OrderItem.map((it) => ({
          ...it,
          unitPriceNaira: koboToNairaNumber(it.unitPriceKobo),
          lineTotalNaira: koboToNairaNumber(it.lineTotalKobo),
        })),
        refunds: order.OrderRefund.map((r) => ({
          ...r,
          amountNaira: koboToNairaNumber(r.amountKobo),
        })),
      },
      auditLogs,
      webhooks,
    })
  );
}
