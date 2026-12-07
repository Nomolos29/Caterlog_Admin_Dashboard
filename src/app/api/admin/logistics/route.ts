import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import type { Prisma } from "@prisma/client";

function inferPickupWindow(date: Date): "10:00 AM" | "1:00 PM" | "4:00 PM" {
  // WAT (UTC+1) cutoff windows:
  // 4:01 PM - 9:30 AM -> 10:00 AM batch
  // 9:31 AM - 12:30 PM -> 1:00 PM batch
  // 12:31 PM - 3:30 PM -> 4:00 PM batch
  // 3:31 PM - 4:00 PM -> 4:00 PM batch
  const watHour = (date.getUTCHours() + 1) % 24;
  const mins = watHour * 60 + date.getUTCMinutes();
  if (mins >= 9 * 60 + 31 && mins <= 12 * 60 + 30) return "1:00 PM";
  if (mins >= 12 * 60 + 31 && mins <= 16 * 60) return "4:00 PM";
  return "10:00 AM";
}

function inferLogisticsStatus(order: {
  logisticsStatus: string | null;
  status: string;
}): string {
  if (order.logisticsStatus) return order.logisticsStatus;
  if (order.status === "RETURN_TO_ORIGIN") return "RTO";
  if (order.status === "DELIVERED" || order.status === "FULFILLED") return "DELIVERED";
  if (order.status === "OUT_FOR_DELIVERY") return "IN_TRANSIT";
  return "AWAITING_PICKUP";
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const hotline = (sp.get("hotline") ?? "").trim();
  const statusFilter = (sp.get("logisticsStatus") ?? "").trim();
  const windowFilter = (sp.get("window") ?? "").trim();

  const where: Prisma.OrderWhereInput = {
    status: {
      in: [
        "PAID",
        "PROCESSING",
        "OUT_FOR_DELIVERY",
        "FULFILLED",
        "DELIVERED",
        "RETURN_TO_ORIGIN",
      ],
    },
  };

  if (hotline) {
    where.OR = [
      { shortCode: { contains: hotline, mode: "insensitive" } },
      { waybillNumber: { contains: hotline, mode: "insensitive" } },
      { riderPhone: { contains: hotline, mode: "insensitive" } },
      { riderName: { contains: hotline, mode: "insensitive" } },
      { Customer: { whatsappPhone: { contains: hotline, mode: "insensitive" } } },
      { Customer: { name: { contains: hotline, mode: "insensitive" } } },
      { Vendor: { businessName: { contains: hotline, mode: "insensitive" } } },
    ];
  }

  const rows = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 150,
    include: {
      Vendor: {
        select: {
          id: true,
          businessName: true,
          whatsappPhone: true,
          baseCity: true,
          baseState: true,
        },
      },
      Customer: {
        select: { name: true, whatsappPhone: true, defaultAddress: true },
      },
    },
  });

  const enriched = rows.map((o) => {
    const pickupWindow =
      o.pickupWindow ?? inferPickupWindow(o.paidAt ?? o.createdAt);
    const logisticsStatus = inferLogisticsStatus(o);
    return serializeBigInt({
      id: o.id,
      shortCode: o.shortCode,
      orderStatus: o.status,
      logisticsStatus,
      pickupWindow,
      courierProvider: o.courierProvider ?? "SHIPBUBBLE",
      waybillNumber: o.waybillNumber,
      riderName: o.riderName,
      riderPhone: o.riderPhone,
      deliveryAddress: o.deliveryAddress ?? o.Customer?.defaultAddress ?? null,
      deliveryLandmark: o.deliveryLandmark,
      shieldedVendorPhone: o.shieldedVendorPhone,
      shippingFeeNaira: koboToNairaNumber(o.shippingFeeKobo),
      totalAmountNaira: koboToNairaNumber(o.totalAmountKobo),
      paidAt: o.paidAt,
      createdAt: o.createdAt,
      vendor: o.Vendor,
      customer: o.Customer,
    });
  });

  const batchCounts = {
    "10:00 AM": enriched.filter((o) => o.pickupWindow === "10:00 AM").length,
    "1:00 PM": enriched.filter((o) => o.pickupWindow === "1:00 PM").length,
    "4:00 PM": enriched.filter((o) => o.pickupWindow === "4:00 PM").length,
  };

  const filtered = enriched.filter((o) => {
    if (statusFilter && o.logisticsStatus !== statusFilter) return false;
    if (windowFilter && o.pickupWindow !== windowFilter) return false;
    return true;
  });

  return NextResponse.json({
    batchCounts,
    shipments: filtered,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const orderId = String(body.orderId ?? "");
  if (!orderId) {
    return NextResponse.json({ error: "orderId is required" }, { status: 400 });
  }

  const logisticsStatus = body.logisticsStatus ? String(body.logisticsStatus) : undefined;
  const courierProvider = body.courierProvider ? String(body.courierProvider) : undefined;
  const waybillNumber = body.waybillNumber !== undefined ? String(body.waybillNumber).trim() || null : undefined;
  const riderName = body.riderName !== undefined ? String(body.riderName).trim() || null : undefined;
  const riderPhone = body.riderPhone !== undefined ? String(body.riderPhone).trim() || null : undefined;
  const pickupWindow = body.pickupWindow ? String(body.pickupWindow) : undefined;

  const updated = await prisma.order.update({
    where: { id: orderId },
    data: {
      ...(logisticsStatus ? { logisticsStatus } : {}),
      ...(courierProvider ? { courierProvider } : {}),
      ...(waybillNumber !== undefined ? { waybillNumber } : {}),
      ...(riderName !== undefined ? { riderName } : {}),
      ...(riderPhone !== undefined ? { riderPhone } : {}),
      ...(pickupWindow ? { pickupWindow } : {}),
      ...(logisticsStatus === "IN_TRANSIT" ? { status: "OUT_FOR_DELIVERY", dispatchedAt: new Date() } : {}),
      ...(logisticsStatus === "DELIVERED" ? { status: "DELIVERED", fulfilledAt: new Date() } : {}),
      ...(logisticsStatus === "RTO" ? { status: "RETURN_TO_ORIGIN" } : {}),
      updatedAt: new Date(),
    },
    select: { id: true, shortCode: true, logisticsStatus: true, waybillNumber: true },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    orderId: updated.id,
    action: "LOGISTICS_UPDATED",
    reason: `Updated shipment ${updated.shortCode} to ${updated.logisticsStatus ?? "unchanged"}`,
    ipAddress: auth.ipAddress,
    metadata: { logisticsStatus, courierProvider, waybillNumber, riderName, riderPhone, pickupWindow },
  });

  return NextResponse.json({ ok: true, shipment: updated });
}
