import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  recordAuditLog,
  requireAdminApi,
  revokeAllUserSessions,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const all = req.nextUrl.searchParams.get("all") === "true";
  const where =
    all && auth.session.role === "SUPER_ADMIN"
      ? { revokedAt: null, expiresAt: { gt: new Date() } }
      : {
          userId: auth.session.userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        };

  const sessions = await prisma.adminSession.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      user: { select: { id: true, fullName: true, email: true, role: true } },
    },
  });

  return NextResponse.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      userId: s.userId,
      userName: s.user.fullName,
      userEmail: s.user.email,
      userRole: s.user.role,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      isCurrent: s.id === auth.session.sessionId,
    })),
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json().catch(() => ({}));
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : null;
  const revokeAllForUserId =
    typeof body.revokeAllForUserId === "string" ? body.revokeAllForUserId : null;

  if (revokeAllForUserId) {
    if (
      revokeAllForUserId !== auth.session.userId &&
      auth.session.role !== "SUPER_ADMIN"
    ) {
      return NextResponse.json(
        { error: "Only Super Admin can revoke another staff member's sessions" },
        { status: 403 }
      );
    }
    const result = await revokeAllUserSessions(revokeAllForUserId);
    await recordAuditLog({
      adminId: auth.session.userId,
      targetUserId: revokeAllForUserId,
      action: "ADMIN_SESSIONS_REVOKED_ALL",
      reason: "Force logged out all active sessions",
      ipAddress: auth.ipAddress,
      metadata: { revokedCount: result.count },
    });
    return NextResponse.json({ ok: true, revokedCount: result.count });
  }

  if (!sessionId) {
    return NextResponse.json(
      { error: "sessionId or revokeAllForUserId is required" },
      { status: 400 }
    );
  }

  const target = await prisma.adminSession.findUnique({ where: { id: sessionId } });
  if (!target) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  if (target.userId !== auth.session.userId && auth.session.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.adminSession.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: target.userId,
    action: "ADMIN_SESSION_REVOKED",
    ipAddress: auth.ipAddress,
    metadata: { sessionId },
  });

  return NextResponse.json({ ok: true });
}
