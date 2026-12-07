import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { normalizeVendorRole } from "@/lib/tier-mapper";
import type { WhatsAppConnectionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const statusFilter = (sp.get("status") ?? "").trim();

  const [vendors, accountUsers, lastMessages] = await Promise.all([
    prisma.vendor.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        businessName: true,
        slug: true,
        role: true,
        whatsappPhone: true,
        whatsappPhoneId: true,
        wabaId: true,
        instagramHandle: true,
        createdAt: true,
      },
    }),
    prisma.accountUser.findMany({
      select: { id: true, email: true, fullName: true, primaryVendorId: true },
    }),
    prisma.chatMessage.groupBy({
      by: ["vendorId"],
      _max: { createdAt: true },
      _count: { _all: true },
    }),
  ]);

  const ownerByVendor = new Map(
    accountUsers
      .filter((a) => a.primaryVendorId)
      .map((a) => [a.primaryVendorId as string, a])
  );
  const msgByVendor = new Map(
    lastMessages.map((m) => [
      m.vendorId,
      { lastAt: m._max.createdAt, count: m._count._all },
    ])
  );

  const allChannels = vendors.map((v) => {
    const owner = ownerByVendor.get(v.id);
    const msg = msgByVendor.get(v.id);
    const waStatus: WhatsAppConnectionStatus = v.whatsappPhoneId
      ? "CONNECTED"
      : v.whatsappPhone
      ? "PENDING_SETUP"
      : "DISCONNECTED";

    return {
      id: owner?.id ?? v.id,
      vendorId: v.id,
      fullName: owner?.fullName ?? v.businessName,
      businessName: v.businessName,
      email: owner?.email ?? `${v.slug}@caterlog`,
      phone: v.whatsappPhone ?? "—",
      role: normalizeVendorRole(v.role),
      whatsappNumber: v.whatsappPhone,
      whatsappPhoneId: v.whatsappPhoneId,
      wabaId: v.wabaId,
      whatsappStatus: waStatus,
      lastWebhookAt: msg?.lastAt ?? null,
      whatsappMonthlyQuotaUsed: msg?.count ?? 0,
      instagramHandle: v.instagramHandle,
      instagramConnected: Boolean(v.instagramHandle),
      facebookConnected: false,
      telegramConnected: false,
      autoFlyerStatus: "IDLE",
      autoFlyerLastRunAt: null,
      autoFlyerLastError: null,
    };
  });

  const channels = allChannels.filter((c) => {
    if (statusFilter && c.whatsappStatus !== statusFilter) return false;
    if (q) {
      const hay = `${c.businessName} ${c.fullName} ${c.email} ${c.whatsappNumber ?? ""} ${c.whatsappPhoneId ?? ""} ${c.wabaId ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const summary = {
    total: allChannels.length,
    connected: allChannels.filter((u) => u.whatsappStatus === "CONNECTED").length,
    pendingSetup: allChannels.filter((u) => u.whatsappStatus === "PENDING_SETUP").length,
    broken: allChannels.filter(
      (u) => u.whatsappStatus !== "CONNECTED" && u.whatsappStatus !== "PENDING_SETUP"
    ).length,
    igConnected: allChannels.filter((u) => u.instagramConnected).length,
    fbConnected: allChannels.filter((u) => u.facebookConnected).length,
    tgConnected: allChannels.filter((u) => u.telegramConnected).length,
    flyerErrors: 0,
  };

  return NextResponse.json({ summary, channels });
}
