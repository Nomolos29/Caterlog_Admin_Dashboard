import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const [orders, vendors, accounts, payouts] = await Promise.all([
    prisma.order.findMany({
      where: {
        OR: [
          { shortCode: { contains: q, mode: "insensitive" } },
          { waybillNumber: { contains: q, mode: "insensitive" } },
          { paymentTransactionRef: { contains: q, mode: "insensitive" } },
        ],
      },
      take: 6,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        shortCode: true,
        status: true,
        totalAmountKobo: true,
        waybillNumber: true,
      },
    }),
    prisma.vendor.findMany({
      where: {
        OR: [
          { businessName: { contains: q, mode: "insensitive" } },
          { slug: { contains: q, mode: "insensitive" } },
          { whatsappPhone: { contains: q, mode: "insensitive" } },
        ],
      },
      take: 6,
      select: { id: true, businessName: true, slug: true, whatsappPhone: true },
    }),
    prisma.accountUser.findMany({
      where: {
        OR: [
          { fullName: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
        ],
      },
      take: 6,
      select: { id: true, fullName: true, email: true, phone: true },
    }),
    auth.session.role !== "SUPPORT_AGENT"
      ? prisma.payoutWithdrawal.findMany({
          where: {
            OR: [
              { reference: { contains: q, mode: "insensitive" } },
              { accountNumber: { contains: q, mode: "insensitive" } },
            ],
          },
          take: 5,
          select: { id: true, reference: true, status: true, netAmountKobo: true },
        })
      : [],
  ]);

  const results = [
    ...orders.map((o) => ({
      type: "ORDER",
      id: o.id,
      title: `Order ${o.shortCode}`,
      subtitle: `${o.status} · ₦${koboToNairaNumber(o.totalAmountKobo).toLocaleString()}${
        o.waybillNumber ? ` · WB ${o.waybillNumber}` : ""
      }`,
      href: `/admin/orders/${o.id}`,
    })),
    ...accounts.map((a) => ({
      type: "USER",
      id: a.id,
      title: a.fullName,
      subtitle: `${a.email}${a.phone ? ` · ${a.phone}` : ""}`,
      href: `/admin/users/${a.id}`,
    })),
    ...vendors.map((v) => ({
      type: "VENDOR",
      id: v.id,
      title: v.businessName,
      subtitle: `@${v.slug}${v.whatsappPhone ? ` · ${v.whatsappPhone}` : ""}`,
      href: `/admin/users/${v.id}`,
    })),
    ...payouts.map((p) => ({
      type: "PAYOUT",
      id: p.id,
      title: `Payout ${p.reference}`,
      subtitle: `${p.status} · ₦${koboToNairaNumber(p.netAmountKobo).toLocaleString()}`,
      href: `/admin/payouts`,
    })),
  ];

  return NextResponse.json({ results });
}
