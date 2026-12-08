import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import {
  blockWhatsAppUserOnMeta,
  unblockWhatsAppUserOnMeta,
} from "@/lib/integrations/meta";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [blacklist, blockedWhatsapp, vendors] = await Promise.all([
    prisma.platformBlacklist.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.blockedWhatsappUser.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.vendor.findMany({
      select: { id: true, businessName: true, whatsappPhoneId: true },
      orderBy: { businessName: "asc" },
      take: 100,
    }),
  ]);

  return NextResponse.json({ blacklist, blockedWhatsapp, vendors });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const action = String(body.action ?? "").toUpperCase();

  if (action === "BLOCK_WHATSAPP") {
    const phone = String(body.phone ?? "").trim();
    const scope = String(body.scope ?? "GLOBAL").toUpperCase();
    const vendorId = body.vendorId ? String(body.vendorId) : null;
    const reason = String(body.reason ?? "").trim();

    if (!phone || reason.length < 4) {
      return NextResponse.json(
        { error: "Phone number and reason (min 4 chars) are required" },
        { status: 400 }
      );
    }

    let metaBlocked = false;
    let metaError: string | null = null;

    if (vendorId) {
      const vendor = await prisma.vendor.findUnique({
        where: { id: vendorId },
        select: { whatsappPhoneId: true },
      });
      if (vendor?.whatsappPhoneId) {
        const res = await blockWhatsAppUserOnMeta({
          phoneId: vendor.whatsappPhoneId,
          userPhone: phone,
        });
        metaBlocked = res.ok;
        metaError = res.error ?? null;
      }
    } else if (process.env.WHATSAPP_PHONE_NUMBER_ID) {
      const res = await blockWhatsAppUserOnMeta({
        phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID,
        userPhone: phone,
      });
      metaBlocked = res.ok;
      metaError = res.error ?? null;
    }

    const record = await prisma.blockedWhatsappUser.create({
      data: {
        phone,
        scope,
        vendorId,
        reason,
        metaBlocked,
        metaError,
        blockedById: auth.session.userId,
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "WHATSAPP_USER_BLOCKED",
      reason,
      ipAddress: auth.ipAddress,
      metadata: { phone, scope, vendorId, metaBlocked, metaError },
    });

    return NextResponse.json({
      ok: true,
      record,
      message: metaBlocked
        ? `Blocked ${phone} on Meta WhatsApp API and Caterlog (${scope}).`
        : `Blocked ${phone} in Caterlog (${scope}). ${metaError ?? "Meta API block requires a message within 24h & token."}`,
    });
  }

  if (action === "ADD_BLACKLIST") {
    if (auth.session.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Super Admin required" }, { status: 403 });
    }
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 4) {
      return NextResponse.json({ error: "Reason is required" }, { status: 400 });
    }
    const entry = await prisma.platformBlacklist.create({
      data: {
        email: body.email ? String(body.email).trim().toLowerCase() : null,
        phone: body.phone ? String(body.phone).trim() : null,
        cacNumber: body.cacNumber ? String(body.cacNumber).trim() : null,
        bankAccountNum: body.bankAccountNum ? String(body.bankAccountNum).trim() : null,
        reason,
        bannedById: auth.session.userId,
      },
    });

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "BLACKLIST_ENTRY_ADDED",
      reason,
      ipAddress: auth.ipAddress,
      metadata: { entryId: entry.id, email: entry.email, phone: entry.phone },
    });

    return NextResponse.json({ ok: true, entry });
  }

  if (action === "GENERATE_DOSSIER") {
    const phone = String(body.phone ?? "").trim();
    if (!phone) {
      return NextResponse.json({ error: "Phone number is required" }, { status: 400 });
    }

    const [customers, messages, disputes] = await Promise.all([
      prisma.customer.findMany({
        where: { whatsappPhone: { contains: phone } },
        include: {
          Vendor: { select: { businessName: true, whatsappPhone: true } },
          Order: {
            take: 20,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              shortCode: true,
              status: true,
              escrowStatus: true,
              totalAmountKobo: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.chatMessage.findMany({
        where: { fromPhone: { contains: phone } },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          createdAt: true,
          sender: true,
          fromPhone: true,
          text: true,
          channel: true,
        },
      }),
      prisma.disputeCase.findMany({
        where: { buyerPhone: { contains: phone } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const dossier = {
      generatedAt: new Date().toISOString(),
      generatedBy: auth.session.email,
      targetPhone: phone,
      platform: "Caterlog Commerce",
      submissionGuidance:
        "Attach this evidence dossier when filing an abuse/fraud report via Meta Business Support Home (WhatsApp Business Abuse) or law enforcement.",
      affectedStores: customers.map((c) => ({
        store: c.Vendor.businessName,
        customerName: c.name,
        totalOrders: c.totalOrdersCount,
        lifetimeSpendNaira: koboToNairaNumber(c.lifetimeSpendKobo),
        orders: c.Order.map((o) => ({
          shortCode: o.shortCode,
          status: o.status,
          escrowStatus: o.escrowStatus,
          totalNaira: koboToNairaNumber(o.totalAmountKobo),
          createdAt: o.createdAt,
        })),
      })),
      disputes,
      recentChatTranscript: messages,
    };

    await recordAuditLog({
      adminId: auth.session.userId,
      action: "META_ABUSE_DOSSIER_EXPORTED",
      reason: `Exported abuse dossier for ${phone}`,
      ipAddress: auth.ipAddress,
      metadata: { phone, messageCount: messages.length, disputeCount: disputes.length },
    });

    return NextResponse.json(serializeBigInt({ ok: true, dossier }));
  }

  return NextResponse.json({ error: "Unsupported safety action" }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const type = String(body.type ?? "");
  const id = String(body.id ?? "");

  if (type === "WHATSAPP") {
    const row = await prisma.blockedWhatsappUser.findUnique({ where: { id } });
    if (row) {
      if (row.vendorId) {
        const vendor = await prisma.vendor.findUnique({
          where: { id: row.vendorId },
          select: { whatsappPhoneId: true },
        });
        if (vendor?.whatsappPhoneId) {
          await unblockWhatsAppUserOnMeta({
            phoneId: vendor.whatsappPhoneId,
            userPhone: row.phone,
          });
        }
      }
      await prisma.blockedWhatsappUser.delete({ where: { id } });
    }
    return NextResponse.json({ ok: true });
  }

  if (type === "BLACKLIST") {
    await prisma.platformBlacklist.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid delete type" }, { status: 400 });
}
