import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [pendingKyc, frozenDisputes, brokenWhatsapp, awaitingPickup] =
    await Promise.all([
      prisma.vendor.count({ where: { verificationStatus: "PENDING_REVIEW" } }),
      prisma.order.count({ where: { escrowStatus: "FROZEN_DISPUTE" } }),
      prisma.vendor.count({ where: { whatsappPhoneId: null } }),
      prisma.order.count({
        where: {
          status: { in: ["PAID", "PROCESSING"] },
        },
      }),
    ]);

  return NextResponse.json({
    pendingKyc,
    frozenDisputes,
    brokenWhatsapp,
    awaitingPickup,
  });
}
