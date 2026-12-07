import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  IMPERSONATION_COOKIE,
  recordAuditLog,
  requireAdminApi,
  signImpersonationToken,
  verifyToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const targetUserId = String(body.targetUserId ?? "");
  const reason = String(body.reason ?? "").trim();

  if (!targetUserId) {
    return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
  }
  if (reason.length < 4) {
    return NextResponse.json(
      { error: "A brief support reason (min 4 characters) is required for audit logging" },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) {
    return NextResponse.json({ error: "Target user not found" }, { status: 404 });
  }

  if (
    target.role === "SUPER_ADMIN" ||
    target.role === "SUPPORT_AGENT" ||
    target.role === "FINANCE_OFFICER"
  ) {
    return NextResponse.json(
      { error: "Cannot impersonate internal staff accounts" },
      { status: 403 }
    );
  }

  const token = await signImpersonationToken({
    adminId: auth.session.userId,
    adminEmail: auth.session.email,
    targetUserId: target.id,
    targetEmail: target.email,
    targetRole: target.role,
    targetFullName: target.businessName || target.fullName,
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: target.id,
    action: "IMPERSONATE_START",
    reason,
    ipAddress: auth.ipAddress,
    metadata: { reason, targetEmail: target.email, targetRole: target.role },
  });

  const res = NextResponse.json({
    ok: true,
    impersonation: {
      targetUserId: target.id,
      email: target.email,
      fullName: target.fullName,
      businessName: target.businessName,
      role: target.role,
    },
  });

  res.cookies.set(IMPERSONATION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 30, // 30 minutes
  });

  return res;
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi(req, { allowSupportAgent: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const impToken = req.cookies.get(IMPERSONATION_COOKIE)?.value;
  const parsed = impToken ? await verifyToken(impToken) : null;

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: parsed?.targetUserId ?? null,
    action: "IMPERSONATE_END",
    ipAddress: auth.ipAddress,
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(IMPERSONATION_COOKIE);
  return res;
}
