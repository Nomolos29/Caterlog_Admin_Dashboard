import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import type { Prisma, WhatsAppConnectionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const status = sp.get("status") as WhatsAppConnectionStatus | null;

  const where: Prisma.UserWhereInput = {
    role: { in: ["VENDOR", "DROPSHIPPER", "HYBRID"] },
  };
  if (status) where.whatsappStatus = status;
  if (q) {
    where.OR = [
      { businessName: { contains: q, mode: "insensitive" } },
      { fullName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { whatsappNumber: { contains: q, mode: "insensitive" } },
      { whatsappPhoneId: { contains: q, mode: "insensitive" } },
      { wabaId: { contains: q, mode: "insensitive" } },
    ];
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ whatsappStatus: "asc" }, { lastWebhookAt: "desc" }],
    select: {
      id: true,
      fullName: true,
      businessName: true,
      email: true,
      phone: true,
      role: true,
      whatsappNumber: true,
      whatsappPhoneId: true,
      wabaId: true,
      whatsappStatus: true,
      lastWebhookAt: true,
      whatsappMonthlyQuotaUsed: true,
      instagramHandle: true,
      instagramConnected: true,
      facebookConnected: true,
      telegramConnected: true,
      autoFlyerStatus: true,
      autoFlyerLastRunAt: true,
      autoFlyerLastError: true,
    },
  });

  const summary = {
    total: users.length,
    connected: users.filter((u) => u.whatsappStatus === "CONNECTED").length,
    pendingSetup: users.filter((u) => u.whatsappStatus === "PENDING_SETUP").length,
    broken: users.filter(
      (u) =>
        u.whatsappStatus === "TOKEN_EXPIRED" || u.whatsappStatus === "DISCONNECTED"
    ).length,
    igConnected: users.filter((u) => u.instagramConnected).length,
    fbConnected: users.filter((u) => u.facebookConnected).length,
    tgConnected: users.filter((u) => u.telegramConnected).length,
    flyerErrors: users.filter((u) => u.autoFlyerStatus === "ERROR").length,
  };

  return NextResponse.json({ summary, channels: users });
}
