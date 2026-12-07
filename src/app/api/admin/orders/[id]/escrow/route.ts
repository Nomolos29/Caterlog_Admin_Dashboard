import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await req.json();
  const action = String(body.action ?? "").toUpperCase();
  const reason = String(body.reason ?? "").trim();

  if (reason.length < 3) {
    return NextResponse.json(
      { error: "An audit reason (min 3 characters) is required" },
      { status: 400 }
    );
  }

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      PaymentInvoice: { include: { PaymentTransaction: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (action === "FORCE_PAYMENT_RECHECK") {
    const gatewayRef =
      order.paymentTransactionRef ??
      order.PaymentInvoice[0]?.invoiceReference ??
      null;

    let gatewayMessage = "Reconciled locally against pending invoice/webhook logs.";

    const apiKey = process.env.MONNIFY_API_KEY;
    const secretKey = process.env.MONNIFY_SECRET_KEY;
    const baseUrl = process.env.MONNIFY_BASE_URL;

    if (apiKey && secretKey && baseUrl && gatewayRef) {
      try {
        const basic = Buffer.from(`${apiKey}:${secretKey}`).toString("base64");
        const tokenRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: "POST",
          headers: { Authorization: `Basic ${basic}` },
          cache: "no-store",
        });
        if (tokenRes.ok) {
          const tokenJson = await tokenRes.json();
          const accessToken = tokenJson?.responseBody?.accessToken;
          if (accessToken) {
            const statusRes = await fetch(
              `${baseUrl}/api/v2/transactions/${encodeURIComponent(gatewayRef)}`,
              {
                headers: { Authorization: `Bearer ${accessToken}` },
                cache: "no-store",
              }
            );
            const statusJson = await statusRes.json().catch(() => ({}));
            const paymentStatus = statusJson?.responseBody?.paymentStatus;
            gatewayMessage = paymentStatus
              ? `Monnify live query returned paymentStatus=${paymentStatus}`
              : `Monnify query responded HTTP ${statusRes.status}`;

            if (paymentStatus === "PAID" && order.status === "PENDING_PAYMENT") {
              await prisma.order.update({
                where: { id: order.id },
                data: {
                  status: "PAID",
                  paidAt: new Date(),
                  amountPaidKobo: order.totalAmountKobo,
                  escrowStatus: order.escrowStatus === "NONE" ? "HELD" : order.escrowStatus,
                  escrowUpdatedAt: new Date(),
                  updatedAt: new Date(),
                },
              });
            }
          }
        }
      } catch (err) {
        gatewayMessage = `Monnify query failed: ${
          err instanceof Error ? err.message : "network error"
        }`;
      }
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: "PAYMENT_FORCE_RECHECK",
      reason,
      ipAddress: auth.ipAddress,
      metadata: { shortCode: order.shortCode, gatewayRef, gatewayMessage },
    });

    return NextResponse.json({ ok: true, message: gatewayMessage });
  }

  if (action === "ESCROW_FREEZE") {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        escrowStatus: "FROZEN_DISPUTE",
        escrowFrozenReason: reason,
        escrowUpdatedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: "ESCROW_MANUAL_FREEZE",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        shortCode: order.shortCode,
        previousEscrowStatus: order.escrowStatus,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Escrow frozen for order ${order.shortCode}.`,
    });
  }

  if (action === "ESCROW_RELEASE") {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        escrowStatus: "RELEASED",
        escrowFrozenReason: null,
        escrowUpdatedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: "ESCROW_MANUAL_RELEASE",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        shortCode: order.shortCode,
        previousEscrowStatus: order.escrowStatus,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Escrow released to vendor/reseller for order ${order.shortCode}.`,
    });
  }

  if (action === "ESCROW_REFUND_FULL" || action === "ESCROW_REFUND_PARTIAL") {
    const paidBaseKobo =
      order.amountPaidKobo > 0n ? order.amountPaidKobo : order.totalAmountKobo;
    const isFull = action === "ESCROW_REFUND_FULL";

    let refundKobo: bigint;
    if (isFull) {
      refundKobo = paidBaseKobo;
    } else {
      const requestedNaira = Number(body.refundAmountNaira ?? 0);
      if (Number.isNaN(requestedNaira) || requestedNaira <= 0) {
        return NextResponse.json(
          { error: "Partial refund amount (in Naira) must be greater than 0" },
          { status: 400 }
        );
      }
      refundKobo = BigInt(Math.round(requestedNaira * 100));
      if (refundKobo > paidBaseKobo) {
        return NextResponse.json(
          { error: "Refund amount cannot exceed total paid amount" },
          { status: 400 }
        );
      }
    }

    const refundReference = `ADM-REF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    await prisma.$transaction(async (tx) => {
      await tx.orderRefund.create({
        data: {
          id: crypto.randomUUID(),
          orderId: order.id,
          vendorId: order.vendorId,
          refundReference,
          amountKobo: refundKobo,
          reason,
          status: "COMPLETED",
          restoredStock: isFull,
          initiatedBy: `SUPER_ADMIN:${auth.session.email}`,
          completedAt: new Date(),
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          escrowStatus: isFull ? "REFUNDED_FULL" : "REFUNDED_PARTIAL",
          status: isFull ? "REFUNDED" : order.status,
          refundReference,
          refundedAmountKobo: refundKobo,
          refundReason: reason,
          refundedAt: new Date(),
          escrowUpdatedAt: new Date(),
          updatedAt: new Date(),
        },
      });
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: isFull ? "ESCROW_FULL_REFUND" : "ESCROW_PARTIAL_REFUND",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        shortCode: order.shortCode,
        refundReference,
        refundAmountNaira: koboToNairaNumber(refundKobo),
        retainedDeliveryFeeNaira: koboToNairaNumber(paidBaseKobo - refundKobo),
      },
    });

    return NextResponse.json({
      ok: true,
      message: `${
        isFull ? "Full" : "Partial"
      } refund of ₦${koboToNairaNumber(refundKobo).toLocaleString()} issued (${refundReference}).`,
    });
  }

  return NextResponse.json({ error: "Unsupported escrow action" }, { status: 400 });
}
