import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { verifyMonnifyTransaction } from "@/lib/integrations/monnify";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const provider = (sp.get("provider") ?? "").trim();
  const status = (sp.get("status") ?? "").trim();

  const events = await prisma.webhookEventLog.findMany({
    where: {
      ...(provider ? { provider } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { receivedAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    summary: {
      total: events.length,
      failed: events.filter((e) => e.status === "FAILED" || !e.signatureValid).length,
      processed: events.filter((e) => e.status === "PROCESSED").length,
    },
    events,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const webhookId = String(body.webhookId ?? "");
  if (!webhookId) {
    return NextResponse.json({ error: "webhookId is required" }, { status: 400 });
  }

  const event = await prisma.webhookEventLog.findUnique({ where: { id: webhookId } });
  if (!event) {
    return NextResponse.json({ error: "Webhook event not found" }, { status: 404 });
  }

  let replayNote = "Marked replayed in webhook log.";
  let newStatus = "PROCESSED";

  if (event.provider === "MONNIFY" && event.reference) {
    const check = await verifyMonnifyTransaction(event.reference);
    if (check.ok && check.paymentStatus === "PAID" && event.orderId) {
      await prisma.order.updateMany({
        where: { id: event.orderId, status: "PENDING_PAYMENT" },
        data: { status: "PAID", paidAt: new Date(), updatedAt: new Date() },
      });
      replayNote = `Verified PAID via Monnify and synced order ${event.orderId}.`;
    } else {
      replayNote = check.error || `Monnify returned status=${check.paymentStatus ?? "UNKNOWN"}`;
    }
  }

  await prisma.webhookEventLog.update({
    where: { id: event.id },
    data: {
      status: newStatus,
      processedAt: new Date(),
      errorMessage: null,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: event.orderId,
    action: "WEBHOOK_REPLAYED",
    reason: replayNote,
    ipAddress: auth.ipAddress,
    metadata: { webhookId: event.id, provider: event.provider, reference: event.reference },
  });

  return NextResponse.json({ ok: true, message: replayNote });
}
