import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, recordAuditLog, requireAdminApi } from "@/lib/auth";
import type { Prisma, UserRole, WhatsAppConnectionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const role = sp.get("role") as UserRole | null;
  const whatsappStatus = sp.get("whatsappStatus") as WhatsAppConnectionStatus | null;
  const status = sp.get("status");
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") ?? 25)));

  const where: Prisma.UsersWhereInput = {};

  if (q) {
    where.OR = [
      { email: { contains: q, mode: "insensitive" } },
      { fullName: { contains: q, mode: "insensitive" } },
      { businessName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
    ];
  }

  if (role) where.role = role;
  if (whatsappStatus) where.whatsappStatus = whatsappStatus;
  if (status === "active") where.isActive = true;
  if (status === "suspended") where.isActive = false;

  const [total, rows] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const users = rows.map((row) => ({
    ...row,
    id: row.userId,
    directoryId: row.id,
  }));

  return NextResponse.json({
    users,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: false });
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
  const created = await prisma.user.create({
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

  await prisma.users.create({
    data: {
      userId: created.id,
      email: created.email,
      phone: created.phone,
      fullName: created.fullName,
      businessName: created.businessName,
      role: created.role,
      isActive: created.isActive,
      isVerified: created.isVerified,
      whatsappStatus: created.whatsappStatus,
      kycStatus: created.kycStatus,
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: created.id,
    action: "USER_CREATED_BY_ADMIN",
    ipAddress: auth.ipAddress,
    metadata: { email: created.email, role: created.role },
  });

  return NextResponse.json({ ok: true, userId: created.id }, { status: 201 });
}
