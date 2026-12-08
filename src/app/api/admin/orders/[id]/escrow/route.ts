import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";
import { notifyVendor } from "@/lib/platform-user";
import {
  initiateMonnifyDisbursement,
  initiateMonnifyRefund,
  verifyMonnifyTransaction,
} from "@/lib/integrations/monnify";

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

  const [order, settings] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: {
        Vendor: true,
        OrderItem: true,
        StockReservation: true,
        PaymentInvoice: { include: { PaymentTransaction: true } },
      },
    }),
    prisma.platformSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    }),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (action === "FORCE_PAYMENT_RECHECK") {
    const gatewayRef =
      order.paymentTransactionRef ??
      order.PaymentInvoice[0]?.invoiceReference ??
      null;

    if (!gatewayRef) {
      return NextResponse.json(
        { error: "No Monnify transaction or invoice reference exists on this order." },
        { status: 400 }
      );
    }

    const result = await verifyMonnifyTransaction(gatewayRef);
    let gatewayMessage = result.ok
      ? `Monnify live query returned paymentStatus=${result.paymentStatus}`
      : result.error || "Monnify verification failed";

    if (result.ok && result.paymentStatus === "PAID" && order.status === "PENDING_PAYMENT") {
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
      gatewayMessage += " — Order automatically promoted to PAID.";
    }

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: "PAYMENT_FORCE_RECHECK",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        shortCode: order.shortCode,
        gatewayRef,
        configured: result.configured,
        gatewayMessage,
      },
    });

    return NextResponse.json({
      ok: true,
      configured: result.configured,
      message: gatewayMessage,
    });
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

    await notifyVendor({
      vendorId: order.vendorId,
      category: "ORDERS",
      title: `Escrow Frozen on Order ${order.shortCode}`,
      message: `Funds for order ${order.shortCode} have been temporarily frozen for dispute review. Reason: ${reason}`,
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
    if (settings.pausePayouts) {
      return NextResponse.json(
        {
          error:
            "Global Payouts Kill-Switch is active in Platform Settings. Disable Pause Payouts before releasing escrow.",
        },
        { status: 409 }
      );
    }

    const releaseKobo =
      order.vendorSplitKobo && order.vendorSplitKobo > 0n
        ? order.vendorSplitKobo
        : order.amountPaidKobo > 0n
        ? order.amountPaidKobo
        : order.totalAmountKobo;

    // Maker-Checker guard if above threshold and not explicitly submitted via approval
    if (
      !body.approvedRequestId &&
      releaseKobo >= settings.makerCheckerThresholdKobo &&
      body.requireApprovalIfAboveThreshold !== false
    ) {
      const approval = await prisma.approvalRequest.create({
        data: {
          action: "ESCROW_RELEASE",
          entityType: "ORDER",
          entityId: order.id,
          amountKobo: releaseKobo,
          payload: { orderId: order.id, shortCode: order.shortCode, reason },
          reason,
          requestedById: auth.session.userId,
        },
      });
      await recordAuditLog({
        adminId: auth.session.userId,
        orderId: order.id,
        action: "APPROVAL_REQUESTED",
        reason,
        ipAddress: auth.ipAddress,
        metadata: { approvalId: approval.id, action: "ESCROW_RELEASE" },
      });
      return NextResponse.json({
        ok: true,
        pendingApproval: true,
        approvalId: approval.id,
        message: `Release of ₦${koboToNairaNumber(releaseKobo).toLocaleString()} exceeds Maker-Checker threshold (₦${koboToNairaNumber(
          settings.makerCheckerThresholdKobo
        ).toLocaleString()}). Queued in Approvals for second-admin sign-off.`,
      });
    }

    const payoutRef = `ESC-REL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    let disbursementNote = "Released in DB.";
    let payoutStatus = "DISPATCHED";

    if (order.Vendor.settlementBankCode && order.Vendor.settlementAccountNum) {
      const disb = await initiateMonnifyDisbursement({
        amountNaira: koboToNairaNumber(releaseKobo),
        reference: payoutRef,
        narration: `Caterlog Escrow Release ${order.shortCode}`,
        destinationBankCode: order.Vendor.settlementBankCode,
        destinationAccountNumber: order.Vendor.settlementAccountNum,
      });
      if (disb.ok) {
        disbursementNote = `Monnify live disbursement initiated (${disb.providerReference}).`;
        payoutStatus = disb.status || "DISPATCHED";
      } else {
        disbursementNote = disb.configured
          ? `Monnify error: ${disb.error}`
          : "Monnify disbursement keys not configured; recorded payout in DB ledger.";
        payoutStatus = disb.configured ? "FAILED" : "PENDING_GATEWAY";
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: {
          escrowStatus: "RELEASED",
          escrowFrozenReason: null,
          escrowUpdatedAt: new Date(),
          updatedAt: new Date(),
        },
      });
      await tx.payoutWithdrawal.create({
        data: {
          id: crypto.randomUUID(),
          vendorId: order.vendorId,
          reference: payoutRef,
          amountKobo: releaseKobo,
          feeKobo: 0n,
          netAmountKobo: releaseKobo,
          bankCode: order.Vendor.settlementBankCode,
          bankName: order.Vendor.settlementBankName || "Settlement Bank",
          accountNumber: order.Vendor.settlementAccountNum || "PENDING",
          accountName: order.Vendor.settlementAccountName || order.Vendor.businessName,
          status: payoutStatus,
          settledAt: payoutStatus === "DISPATCHED" ? new Date() : null,
        },
      });
    });

    await notifyVendor({
      vendorId: order.vendorId,
      category: "PAYOUTS",
      title: `Escrow Released for Order ${order.shortCode}`,
      message: `₦${koboToNairaNumber(releaseKobo).toLocaleString()} has been released (${payoutRef}).`,
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: order.id,
      action: "ESCROW_MANUAL_RELEASE",
      reason,
      ipAddress: auth.ipAddress,
      metadata: {
        shortCode: order.shortCode,
        payoutRef,
        payoutStatus,
        disbursementNote,
        amountNaira: koboToNairaNumber(releaseKobo),
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Escrow released (${payoutRef}). ${disbursementNote}`,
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

    // Maker-Checker guard
    if (
      !body.approvedRequestId &&
      refundKobo >= settings.makerCheckerThresholdKobo &&
      body.requireApprovalIfAboveThreshold !== false
    ) {
      const approval = await prisma.approvalRequest.create({
        data: {
          action,
          entityType: "ORDER",
          entityId: order.id,
          amountKobo: refundKobo,
          payload: {
            orderId: order.id,
            shortCode: order.shortCode,
            refundAmountNaira: koboToNairaNumber(refundKobo),
            reason,
          },
          reason,
          requestedById: auth.session.userId,
        },
      });
      await recordAuditLog({
        adminId: auth.session.userId,
        orderId: order.id,
        action: "APPROVAL_REQUESTED",
        reason,
        ipAddress: auth.ipAddress,
        metadata: { approvalId: approval.id, action, amountNaira: koboToNairaNumber(refundKobo) },
      });
      return NextResponse.json({
        ok: true,
        pendingApproval: true,
        approvalId: approval.id,
        message: `Refund of ₦${koboToNairaNumber(refundKobo).toLocaleString()} exceeds Maker-Checker threshold. Queued in Approvals for second-admin approval.`,
      });
    }

    const refundReference = `ADM-REF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const gatewayRef =
      order.paymentTransactionRef ??
      order.PaymentInvoice[0]?.PaymentTransaction[0]?.providerTransactionRef ??
      null;

    let providerRefundRef: string | null = null;
    let refundStatus = "COMPLETED";
    let gatewayNote = "Recorded in DB.";

    if (gatewayRef) {
      const monnifyRefund = await initiateMonnifyRefund({
        transactionReference: gatewayRef,
        refundReference,
        refundAmountNaira: koboToNairaNumber(refundKobo),
        refundReason: reason,
      });
      if (monnifyRefund.ok) {
        providerRefundRef = monnifyRefund.providerRefundRef ?? null;
        refundStatus = monnifyRefund.status || "PENDING";
        gatewayNote = `Monnify refund initiated (${providerRefundRef}).`;
      } else {
        gatewayNote = monnifyRefund.configured
          ? `Monnify refund error: ${monnifyRefund.error}`
          : "Monnify refund keys not configured; recorded refund in DB.";
        refundStatus = monnifyRefund.configured ? "FAILED" : "PENDING_GATEWAY";
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.orderRefund.create({
        data: {
          id: crypto.randomUUID(),
          orderId: order.id,
          vendorId: order.vendorId,
          refundReference,
          providerRefundRef,
          amountKobo: refundKobo,
          reason,
          status: refundStatus,
          restoredStock: isFull,
          initiatedBy: `SUPER_ADMIN:${auth.session.email}`,
          completedAt: refundStatus === "COMPLETED" ? new Date() : null,
        },
      });

      // Atomically restore inventory & release active stock reservations on full refund
      if (isFull && !order.reservationReleased) {
        for (const item of order.OrderItem) {
          await tx.product.update({
            where: { id: item.productId },
            data: {
              stockTotal: { increment: item.quantity },
              updatedAt: new Date(),
            },
          });
          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stockTotal: { increment: item.quantity } },
            });
          }
        }
        await tx.stockReservation.updateMany({
          where: { orderId: order.id, status: "ACTIVE" },
          data: { status: "RELEASED" },
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          escrowStatus: isFull ? "REFUNDED_FULL" : "REFUNDED_PARTIAL",
          status: isFull ? "REFUNDED" : order.status,
          reservationReleased: isFull ? true : order.reservationReleased,
          refundReference,
          refundedAmountKobo: refundKobo,
          refundReason: reason,
          refundedAt: new Date(),
          escrowUpdatedAt: new Date(),
          updatedAt: new Date(),
        },
      });
    });

    await notifyVendor({
      vendorId: order.vendorId,
      category: "ORDERS",
      title: `${isFull ? "Full" : "Partial"} Refund Issued (${order.shortCode})`,
      message: `A refund of ₦${koboToNairaNumber(refundKobo).toLocaleString()} was issued (${refundReference}).${
        isFull ? " Inventory has been automatically restored." : ""
      }`,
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
        providerRefundRef,
        refundStatus,
        gatewayNote,
        restoredStock: isFull,
        refundAmountNaira: koboToNairaNumber(refundKobo),
        retainedDeliveryFeeNaira: koboToNairaNumber(paidBaseKobo - refundKobo),
      },
    });

    return NextResponse.json({
      ok: true,
      message: `${
        isFull ? "Full" : "Partial"
      } refund of ₦${koboToNairaNumber(refundKobo).toLocaleString()} issued (${refundReference}). ${gatewayNote}`,
    });
  }

  return NextResponse.json({ error: "Unsupported escrow action" }, { status: 400 });
}
