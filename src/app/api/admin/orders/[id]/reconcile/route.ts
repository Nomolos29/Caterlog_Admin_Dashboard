import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import type { OrderStatus } from "@prisma/client";

const ALLOWED_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PARTIALLY_PAID",
  "PAID",
  "PROCESSING",
  "OUT_FOR_DELIVERY",
  "FULFILLED",
  "DELIVERED",
  "RETURN_TO_ORIGIN",
  "CANCELLED",
  "EXPIRED",
  "REFUNDED",
];

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi(req, { allowSupportAgent: false });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await req.json();
  const targetStatus = String(body.status ?? "") as OrderStatus;
  const reason = String(body.reason ?? "Manual Super Admin reconciliation");

  if (!ALLOWED_STATUSES.includes(targetStatus)) {
    return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const previousStatus = order.status;
  const updated = await prisma.order.update({
    where: { id },
    data: {
      status: targetStatus,
      paidAt: targetStatus === "PAID" && !order.paidAt ? new Date() : order.paidAt,
      fulfilledAt:
        (targetStatus === "FULFILLED" || targetStatus === "DELIVERED") && !order.fulfilledAt
          ? new Date()
          : order.fulfilledAt,
      amountPaidKobo:
        targetStatus === "PAID" && order.amountPaidKobo === 0n
          ? order.totalAmountKobo
          : order.amountPaidKobo,
      updatedAt: new Date(),
    },
    select: {
      id: true,
      shortCode: true,
      status: true,
      updatedAt: true,
    },
  });

  await prisma.webhookEventLog.updateMany({
    where: { orderId: id },
    data: {
      status: "PROCESSED",
      processedAt: new Date(),
      errorMessage: null,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: order.id,
    action: "ORDER_OVERRIDE",
    reason,
    ipAddress: auth.ipAddress,
    metadata: {
      orderId: order.id,
      shortCode: order.shortCode,
      previousStatus,
      newStatus: targetStatus,
      reason,
    },
  });

  return NextResponse.json({ ok: true, order: updated });
}
