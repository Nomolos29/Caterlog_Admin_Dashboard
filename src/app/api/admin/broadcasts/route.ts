import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const broadcasts = await prisma.platformBroadcast.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ broadcasts });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const title = String(body.title ?? "").trim();
  const message = String(body.message ?? "").trim();
  const audience = String(body.audience ?? "ALL").toUpperCase();
  const channel = String(body.channel ?? "IN_APP").toUpperCase();

  if (title.length < 3 || message.length < 5) {
    return NextResponse.json(
      { error: "Title (min 3 chars) and message (min 5 chars) are required" },
      { status: 400 }
    );
  }

  const vendorWhere =
    audience === "VERIFIED"
      ? { verificationStatus: "VERIFIED" as const }
      : audience === "UNVERIFIED"
      ? { verificationStatus: { not: "VERIFIED" as const } }
      : audience === "VENDORS"
      ? { role: { in: ["vendor", "supplier"] } }
      : audience === "RESELLERS"
      ? { role: { in: ["reseller", "dropshipper"] } }
      : {};

  const recipients = await prisma.vendor.findMany({
    where: vendorWhere,
    select: { id: true },
  });

  const batchKey = `BROADCAST_${Date.now()}`;
  if (recipients.length > 0) {
    await prisma.vendorNotification.createMany({
      data: recipients.map((v) => ({
        id: crypto.randomUUID(),
        vendorId: v.id,
        notificationKey: `${batchKey}_${v.id.slice(0, 8)}`,
        title,
        message,
        category: "ANNOUNCEMENT",
      })),
      skipDuplicates: true,
    });
  }

  const broadcast = await prisma.platformBroadcast.create({
    data: {
      title,
      message,
      channel,
      audience,
      recipientCount: recipients.length,
      sentById: auth.session.userId,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    action: "PLATFORM_BROADCAST_SENT",
    reason: title,
    ipAddress: auth.ipAddress,
    metadata: {
      broadcastId: broadcast.id,
      audience,
      channel,
      recipientCount: recipients.length,
    },
  });

  return NextResponse.json({ ok: true, broadcast }, { status: 201 });
}
