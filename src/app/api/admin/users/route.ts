import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import type { Prisma, UserRole, WhatsAppConnectionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const role = sp.get("role") as UserRole | null;
  const whatsappStatus = sp.get("whatsappStatus") as WhatsAppConnectionStatus | null;
  const status = sp.get("status");
  const trustLevelParam = sp.get("trustLevel");
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") ?? 20)));

  const where: Prisma.UserWhereInput = {};

  if (q) {
    where.OR = [
      { email: { contains: q, mode: "insensitive" } },
      { fullName: { contains: q, mode: "insensitive" } },
      { businessName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { whatsappPhoneId: { contains: q, mode: "insensitive" } },
      { whatsappNumber: { contains: q, mode: "insensitive" } },
    ];
  }

  if (role) where.role = role;
  if (whatsappStatus) where.whatsappStatus = whatsappStatus;
  if (status === "active") where.isActive = true;
  if (status === "suspended") where.isActive = false;
  if (trustLevelParam !== null && trustLevelParam !== "") {
    const parsed = Number(trustLevelParam);
    if (!Number.isNaN(parsed)) where.trustLevel = parsed;
  }

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        businessName: true,
        role: true,
        isActive: true,
        isVerified: true,
        lastLoginAt: true,
        lastLoginIp: true,
        loginCount: true,
        twoFactorEnabled: true,
        whatsappNumber: true,
        whatsappPhoneId: true,
        whatsappStatus: true,
        kycStatus: true,
        trustLevel: true,
        subscriptionTier: true,
        subscriptionStatus: true,
        subscriptionPaidNgnKobo: true,
        subscriptionRenewsAt: true,
        createdAt: true,
      },
    }),
  ]);

  const users = rows.map((u) =>
    serializeBigInt({
      ...u,
      passwordStatus: "ENCRYPTED_SET",
      subscriptionPaidNgn: u.subscriptionPaidNgnKobo
        ? koboToNairaNumber(u.subscriptionPaidNgnKobo)
        : 0,
    })
  );

  return NextResponse.json({
    users,
    currentAdminRole: auth.session.role,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowedRoles: ["SUPER_ADMIN"] });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const email = String(body.email ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").trim();
  const fullName = String(body.fullName ?? "").trim();
  const businessName = body.businessName ? String(body.businessName).trim() : null;
  const role = (body.role ?? "VENDOR") as UserRole;
  const password = String(body.password ?? "CaterlogTemp#2026");

  if (!email || !phone || !fullName) {
    return NextResponse.json(
      { error: "fullName, email, and phone are required" },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { phone }] },
  });
  if (existing) {
    return NextResponse.json(
      { error: "User with this email or phone already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);
  const created = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email,
        phone,
        passwordHash,
        fullName,
        businessName,
        role,
        isActive: true,
        whatsappNumber: phone,
      },
    });

    await tx.users.create({
      data: {
        userId: u.id,
        email: u.email,
        phone: u.phone,
        fullName: u.fullName,
        businessName: u.businessName,
        role: u.role,
        isActive: u.isActive,
        isVerified: u.isVerified,
        whatsappStatus: u.whatsappStatus,
        kycStatus: u.kycStatus,
      },
    });
    return u;
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: created.id,
    action: "USER_CREATED_BY_ADMIN",
    reason: `Provisioned ${created.role} account`,
    ipAddress: auth.ipAddress,
    metadata: { email: created.email, role: created.role },
  });

  return NextResponse.json({ ok: true, userId: created.id }, { status: 201 });
}
