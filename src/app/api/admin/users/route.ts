import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword, isStaffRole, recordAuditLog, requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber, serializeBigInt } from "@/lib/money";
import { sendStaffInviteEmail } from "@/lib/mailer";
import { normalizeSubscriptionTier, normalizeVendorRole } from "@/lib/tier-mapper";
import type { Prisma, UserRole, WhatsAppConnectionStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const sp = req.nextUrl.searchParams;
  const scope = (sp.get("scope") ?? "platform").toLowerCase(); // "platform" | "staff"
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const role = sp.get("role") as UserRole | null;
  const whatsappStatus = sp.get("whatsappStatus") as WhatsAppConnectionStatus | null;
  const trustLevelParam = sp.get("trustLevel");
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") ?? 20)));

  if (scope === "staff") {
    const where: Prisma.UserWhereInput = {
      role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] },
    };
    if (role) where.role = role;
    if (q) {
      where.OR = [
        { email: { contains: q, mode: "insensitive" } },
        { fullName: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
      ];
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

    return NextResponse.json({
      users: rows.map((u) =>
        serializeBigInt({
          ...u,
          source: "STAFF",
          passwordStatus: "ENCRYPTED_SET",
          subscriptionPaidNgn: u.subscriptionPaidNgnKobo
            ? koboToNairaNumber(u.subscriptionPaidNgnKobo)
            : 0,
        })
      ),
      currentAdminRole: auth.session.role,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  }

  // Real Platform Users from main Caterlog app: AccountUser + Vendor + MarketBoostListing
  const [accountUsers, vendors] = await Promise.all([
    prisma.accountUser.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.vendor.findMany({
      include: {
        MarketBoostListing: true,
        _count: { select: { Product: true, Order: true } },
      },
    }),
  ]);

  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const now = new Date();

  const merged = accountUsers.map((au) => {
    const v = au.primaryVendorId ? vendorById.get(au.primaryVendorId) ?? null : null;
    const normalizedRole = normalizeVendorRole(v?.role);
    const waStatus: WhatsAppConnectionStatus = v?.whatsappPhoneId
      ? "CONNECTED"
      : v?.whatsappPhone
      ? "PENDING_SETUP"
      : "DISCONNECTED";
    const subTier = normalizeSubscriptionTier(v?.MarketBoostListing?.subscriptionPlan);
    const trustLevel = v?.verificationStatus === "VERIFIED" ? 1 : 0;

    return {
      id: au.id,
      source: "ACCOUNT_USER",
      email: au.email,
      phone: au.phone ?? v?.whatsappPhone ?? "—",
      fullName: au.fullName,
      businessName: v?.businessName ?? null,
      vendorId: v?.id ?? null,
      role: normalizedRole,
      isActive: !(au.lockedUntil && au.lockedUntil > now),
      isVerified: Boolean(au.emailVerifiedAt) || v?.verificationStatus === "VERIFIED",
      passwordStatus: "ENCRYPTED_SET",
      lastLoginAt: au.lastLoginAt,
      lastLoginIp: null,
      loginCount: au.lastLoginAt ? 1 : 0,
      whatsappPhoneId: v?.whatsappPhoneId ?? null,
      whatsappStatus: waStatus,
      kycStatus: v?.verificationStatus ?? "UNVERIFIED",
      trustLevel,
      subscriptionTier: subTier,
      subscriptionStatus: subTier ? "ACTIVE" : "FREE",
      subscriptionPaidNgn: 0,
      subscriptionRenewsAt: null,
      createdAt: au.createdAt,
    };
  });

  const filtered = merged.filter((u) => {
    if (role && u.role !== role) return false;
    if (whatsappStatus && u.whatsappStatus !== whatsappStatus) return false;
    if (trustLevelParam !== null && trustLevelParam !== "" && u.trustLevel !== Number(trustLevelParam)) {
      return false;
    }
    if (q) {
      const hay = `${u.fullName} ${u.businessName ?? ""} ${u.email} ${u.phone} ${u.whatsappPhoneId ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return NextResponse.json({
    users: paged,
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
  const role = (body.role ?? "SUPPORT_AGENT") as UserRole;
  const staffAccount = isStaffRole(role);
  const generatedTempPassword = `Cat!${crypto.randomBytes(5).toString("hex")}A9`;
  const password = body.password ? String(body.password) : generatedTempPassword;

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
        mustChangePassword: staffAccount,
        twoFactorEnabled: false,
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

  let emailStatus: { sent: boolean; provider: string; detail: string } | null = null;
  if (staffAccount) {
    const origin = req.nextUrl.origin;
    emailStatus = await sendStaffInviteEmail({
      to: created.email,
      fullName: created.fullName,
      role: created.role,
      temporaryPassword: password,
      loginUrl: `${origin}/login`,
    });
  }

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: created.id,
    action: staffAccount ? "STAFF_PROVISIONED" : "USER_CREATED_BY_ADMIN",
    reason: `Provisioned ${created.role} account${staffAccount ? " (first-login password + 2FA required)" : ""}`,
    ipAddress: auth.ipAddress,
    metadata: { email: created.email, role: created.role, emailSent: emailStatus?.sent ?? false },
  });

  return NextResponse.json(
    {
      ok: true,
      userId: created.id,
      temporaryPassword: staffAccount ? password : undefined,
      emailStatus,
    },
    { status: 201 }
  );
}
