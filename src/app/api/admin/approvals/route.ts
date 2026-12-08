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

  const status = (req.nextUrl.searchParams.get("status") ?? "").trim();

  const [requests, staff] = await Promise.all([
    prisma.approvalRequest.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.user.findMany({
      where: { role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] } },
      select: { id: true, fullName: true, email: true, role: true },
    }),
  ]);

  const staffMap = new Map(staff.map((s) => [s.id, s]));

  return NextResponse.json(
    serializeBigInt({
      currentAdminId: auth.session.userId,
      summary: {
        pending: requests.filter((r) => r.status === "PENDING").length,
        approved: requests.filter((r) => r.status === "APPROVED" || r.status === "EXECUTED").length,
        rejected: requests.filter((r) => r.status === "REJECTED").length,
      },
      requests: requests.map((r) => ({
        ...r,
        amountNaira: r.amountKobo ? koboToNairaNumber(r.amountKobo) : null,
        requestedBy: staffMap.get(r.requestedById) ?? null,
        reviewedBy: r.reviewedById ? staffMap.get(r.reviewedById) ?? null : null,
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
  const requestId = String(body.requestId ?? "");
  const decision = String(body.decision ?? "").toUpperCase(); // APPROVE | REJECT
  const reviewNotes = String(body.reviewNotes ?? "").trim();

  if (!requestId || (decision !== "APPROVE" && decision !== "REJECT")) {
    return NextResponse.json(
      { error: "requestId and decision (APPROVE | REJECT) are required" },
      { status: 400 }
    );
  }

  const request = await prisma.approvalRequest.findUnique({ where: { id: requestId } });
  if (!request || request.status !== "PENDING") {
    return NextResponse.json(
      { error: "Pending approval request not found" },
      { status: 404 }
    );
  }

  // Enforce Four-Eyes (Maker-Checker) rule if more than 1 Super Admin exists
  const superAdminCount = await prisma.user.count({
    where: { role: "SUPER_ADMIN", isActive: true },
  });
  if (
    decision === "APPROVE" &&
    request.requestedById === auth.session.userId &&
    superAdminCount > 1
  ) {
    return NextResponse.json(
      {
        error:
          "Maker-Checker policy: you cannot approve your own high-value request when another Super Admin is active.",
      },
      { status: 403 }
    );
  }

  if (decision === "REJECT") {
    await prisma.approvalRequest.update({
      where: { id: request.id },
      data: {
        status: "REJECTED",
        reviewedById: auth.session.userId,
        reviewNotes: reviewNotes || "Rejected by reviewer",
      },
    });
    await recordAuditLog({
      adminId: auth.session.userId,
      orderId: request.entityType === "ORDER" ? request.entityId : null,
      action: "APPROVAL_REJECTED",
      reason: reviewNotes || "Rejected",
      ipAddress: auth.ipAddress,
      metadata: { approvalId: request.id, requestedAction: request.action },
    });
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  // Mark APPROVED (and execute order escrow actions if applicable)
  let finalStatus = "APPROVED";
  if (
    request.entityType === "ORDER" &&
    (request.action === "ESCROW_RELEASE" ||
      request.action === "ESCROW_REFUND_FULL" ||
      request.action === "ESCROW_REFUND_PARTIAL")
  ) {
    const payload = (request.payload ?? {}) as Record<string, unknown>;
    const internalUrl = new URL(
      `/api/admin/orders/${request.entityId}/escrow`,
      req.nextUrl.origin
    );
    const cookieHeader = req.headers.get("cookie") ?? "";
    const execRes = await fetch(internalUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: cookieHeader,
      },
      body: JSON.stringify({
        action: request.action,
        reason: `${request.reason} [Approved by ${auth.session.email}]`,
        refundAmountNaira: payload.refundAmountNaira,
        approvedRequestId: request.id,
        requireApprovalIfAboveThreshold: false,
      }),
    });
    finalStatus = execRes.ok ? "EXECUTED" : "FAILED";
  }

  await prisma.approvalRequest.update({
    where: { id: request.id },
    data: {
      status: finalStatus,
      reviewedById: auth.session.userId,
      reviewNotes: reviewNotes || "Approved",
      executedAt: finalStatus === "EXECUTED" ? new Date() : null,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: request.entityType === "ORDER" ? request.entityId : null,
    action: "APPROVAL_APPROVED",
    reason: reviewNotes || "Approved and executed",
    ipAddress: auth.ipAddress,
    metadata: { approvalId: request.id, requestedAction: request.action, finalStatus },
  });

  return NextResponse.json({ ok: true, status: finalStatus });
}
