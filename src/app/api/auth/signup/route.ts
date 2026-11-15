import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp, hashPassword, signSessionToken } from "@/lib/auth";
import type { UserRole } from "@prisma/client";

const ALLOWED_SIGNUP_ROLES: UserRole[] = ["VENDOR", "DROPSHIPPER", "HYBRID"];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = String(body.phone ?? "").trim();
    const password = String(body.password ?? "");
    const fullName = String(body.fullName ?? "").trim();
    const businessName = body.businessName ? String(body.businessName).trim() : null;
    const requestedRole = String(body.role ?? "VENDOR").toUpperCase() as UserRole;
    const role: UserRole = ALLOWED_SIGNUP_ROLES.includes(requestedRole)
      ? requestedRole
      : "VENDOR";

    if (!email || !phone || !password || !fullName) {
      return NextResponse.json(
        { error: "fullName, email, phone, and password are required" },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with that email or phone already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const ip = getClientIp(req);

    const user = await prisma.user.create({
      data: {
        email,
        phone,
        passwordHash,
        fullName,
        businessName,
        role,
        isActive: true,
        isVerified: false,
        whatsappNumber: phone,
        lastLoginAt: new Date(),
        lastLoginIp: ip,
        loginCount: 1,
      },
    });

    await prisma.users.create({
      data: {
        userId: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        businessName: user.businessName,
        role: user.role,
        isActive: user.isActive,
        isVerified: user.isVerified,
        whatsappStatus: user.whatsappStatus,
        kycStatus: user.kycStatus,
        lastLoginAt: user.lastLoginAt,
        loginCount: user.loginCount,
      },
    });

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    });

    return NextResponse.json(
      {
        ok: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          fullName: user.fullName,
          businessName: user.businessName,
          role: user.role,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Signup error:", error);
    return NextResponse.json({ error: "Failed to register user" }, { status: 500 });
  }
}
