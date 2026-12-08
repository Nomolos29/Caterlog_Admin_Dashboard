import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { notifyVendor } from "@/lib/platform-user";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const status = (req.nextUrl.searchParams.get("status") ?? "").trim();
  const priority = (req.nextUrl.searchParams.get("priority") ?? "").trim();

  const [disputes, staff] = await Promise.all([
    prisma.disputeCase.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    }),
    prisma.user.findMany({
      where: { role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] } },
      select: { id: true, fullName: true, email: true, role: true },
    }),
  ]);

  const orderIds = Array.from(new Set(disputes.map((d) => d.orderId)));
  const vendorIds = Array.from(new Set(disputes.map((d) => d.vendorId)));

  const [orders, vendors] = await Promise.all([
    orderIds.length
      ? prisma.order.findMany({
          where: { id: { in: orderIds } },
          select: { id: true, shortCode: true, status: true, escrowStatus: true },
        })
      : [],
    vendorIds.length
      ? prisma.vendor.findMany({
          where: { id: { in: vendorIds } },
          select: { id: true, businessName: true, slug: true },
        })
      : [],
  ]);

  const orderMap = new Map(orders.map((o) => [o.id, o]));
  const vendorMap = new Map(vendors.map((v) => [v.id, v]));
  const staffMap = new Map(staff.map((s) => [s.id, s]));

  return NextResponse.json({
    summary: {
      open: disputes.filter((d) => d.status === "OPEN" || d.status === "UNDER_REVIEW").length,
      escalated: disputes.filter((d) => d.status === "ESCALATED").length,
      resolved: disputes.filter((d) => d.status.startsWith("RESOLVED") || d.status === "CLOSED").length,
    },
    staff,
    disputes: disputes.map((d) => ({
      ...d,
      order: orderMap.get(d.orderId) ?? null,
      vendor: vendorMap.get(d.vendorId) ?? null,
      assignee: d.assignedToId ? staffMap.get(d.assignedToId) ?? null : null,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const orderId = String(body.orderId ?? "").trim();
  const category = String(body.category ?? "NON_DELIVERY").toUpperCase();
  const priority = String(body.priority ?? "MEDIUM").toUpperCase();
  const summary = String(body.summary ?? "").trim();

  if (!orderId || summary.length < 5) {
    return NextResponse.json(
      { error: "orderId and a summary (min 5 chars) are required" },
      { status: 400 }
    );
  }

  const order = await prisma.order.findFirst({
    where: {
      OR: [{ id: orderId }, { shortCode: { equals: orderId, mode: "insensitive" } }],
    },
    include: { Customer: { select: { whatsappPhone: true } } },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found by ID or short code" }, { status: 404 });
  }

  const slaHours = priority === "CRITICAL" ? 4 : priority === "HIGH" ? 12 : 24;
  const dispute = await prisma.disputeCase.create({
    data: {
      orderId: order.id,
      vendorId: order.vendorId,
      buyerPhone: order.Customer?.whatsappPhone ?? null,
      category,
      priority,
      summary,
      assignedToId: auth.session.userId,
      slaDueAt: new Date(Date.now() + slaHours * 60 * 60 * 1000),
    },
  });

  await notifyVendor({
    vendorId: order.vendorId,
    category: "DISPUTES",
    title: `Dispute Opened on Order ${order.shortCode}`,
    message: `Caterlog Support opened a ${priority} priority dispute (${category}): ${summary}`,
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: order.id,
    action: "DISPUTE_CASE_CREATED",
    reason: summary,
    ipAddress: auth.ipAddress,
    metadata: { disputeId: dispute.id, category, priority },
  });

  return NextResponse.json({ ok: true, dispute }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const disputeId = String(body.disputeId ?? "");
  const status = String(body.status ?? "").toUpperCase();
  const resolutionNotes = String(body.resolutionNotes ?? "").trim();
  const assignedToId = typeof body.assignedToId === "string" ? body.assignedToId : undefined;

  if (!disputeId) {
    return NextResponse.json({ error: "disputeId is required" }, { status: 400 });
  }

  const isResolved = status.startsWith("RESOLVED") || status === "CLOSED";
  const updated = await prisma.disputeCase.update({
    where: { id: disputeId },
    data: {
      ...(status ? { status } : {}),
      ...(resolutionNotes ? { resolutionNotes } : {}),
      ...(assignedToId !== undefined ? { assignedToId: assignedToId || null } : {}),
      ...(isResolved ? { resolvedAt: new Date() } : {}),
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: updated.orderId,
    action: "DISPUTE_CASE_UPDATED",
    reason: resolutionNotes || `Status changed to ${updated.status}`,
    ipAddress: auth.ipAddress,
    metadata: { disputeId: updated.id, status: updated.status },
  });

  return NextResponse.json({ ok: true, dispute: updated });
}
