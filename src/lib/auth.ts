import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { prisma } from "./prisma";
import type { UserRole, Prisma } from "@prisma/client";

export const ADMIN_SESSION_COOKIE = "caterlog_admin_session";
export const PENDING_2FA_COOKIE = "caterlog_pending_2fa";
export const IMPERSONATION_COOKIE = "caterlog_impersonation_token";

const BCRYPT_COST = 12;

export const INTERNAL_STAFF_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "SUPPORT_AGENT",
  "FINANCE_OFFICER",
];

export function isStaffRole(
  role: string
): role is "SUPER_ADMIN" | "SUPPORT_AGENT" | "FINANCE_OFFICER" {
  return (
    role === "SUPER_ADMIN" ||
    role === "SUPPORT_AGENT" ||
    role === "FINANCE_OFFICER"
  );
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET environment variable is required in production");
    }
    return new TextEncoder().encode("caterlog-dev-secret-change-in-production");
  }
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  type: "admin_session" | "pending_2fa" | "impersonation";
  twoFactorVerified?: boolean;
  sessionId?: string;
  impersonatedBy?: string;
  targetUserId?: string;
  impersonationMode?: "READ_ONLY" | "WRITE";
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createAdminSession(params: {
  userId: string;
  token: string;
  ipAddress?: string;
  userAgent?: string;
  ttlMs?: number;
}) {
  const ttlMs = params.ttlMs ?? 8 * 60 * 60 * 1000;
  return prisma.adminSession.create({
    data: {
      userId: params.userId,
      tokenHash: hashSessionToken(params.token),
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent?.slice(0, 250) ?? null,
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });
}

export async function revokeAdminSessionByToken(token: string) {
  try {
    await prisma.adminSession.updateMany({
      where: { tokenHash: hashSessionToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } catch {
    // Ignore if session row doesn't exist
  }
}

export async function revokeAllUserSessions(userId: string) {
  return prisma.adminSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function isSessionRevoked(token: string, sessionId?: string): Promise<boolean> {
  if (!sessionId) return false;
  const sessionRow = await prisma.adminSession.findFirst({
    where: {
      OR: [{ id: sessionId }, { tokenHash: hashSessionToken(token) }],
    },
    select: { revokedAt: true, expiresAt: true },
  });
  if (!sessionRow) return true;
  if (sessionRow.revokedAt !== null) return true;
  if (sessionRow.expiresAt.getTime() < Date.now()) return true;
  return false;
}

export async function hashPassword(plaintext: string): Promise<string> {
  return bcrypt.hash(plaintext, BCRYPT_COST);
}

export async function verifyPassword(plaintext: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plaintext, hash);
}

export async function signSessionToken(
  payload: Omit<SessionPayload, "type">,
  expiresIn = "8h"
): Promise<string> {
  return new SignJWT({
    ...payload,
    type: "admin_session",
    twoFactorVerified: payload.twoFactorVerified ?? false,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecret());
}

export async function signPendingTwoFactorToken(
  payload: Omit<SessionPayload, "type" | "twoFactorVerified">,
  expiresIn = "10m"
): Promise<string> {
  return new SignJWT({
    ...payload,
    type: "pending_2fa",
    twoFactorVerified: false,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecret());
}

export async function signImpersonationToken(params: {
  adminId: string;
  adminEmail: string;
  targetUserId: string;
  targetEmail: string;
  targetRole: UserRole;
  targetFullName: string;
}): Promise<string> {
  return new SignJWT({
    userId: params.targetUserId,
    email: params.targetEmail,
    role: params.targetRole,
    fullName: params.targetFullName,
    type: "impersonation",
    impersonatedBy: params.adminId,
    targetUserId: params.targetUserId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(getJwtSecret());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function getAdminSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (
    !payload ||
    payload.type !== "admin_session" ||
    !isStaffRole(payload.role)
  ) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      twoFactorEnabled: true,
    },
  });

  if (!user || !user.isActive || !user.twoFactorEnabled || payload.twoFactorVerified !== true || !isStaffRole(user.role)) {
    return null;
  }

  if (await isSessionRevoked(token, payload.sessionId)) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    type: "admin_session",
    twoFactorVerified: Boolean(payload.twoFactorVerified),
    sessionId: payload.sessionId,
  };
}

export async function requireAdminApi(
  req: NextRequest,
  options: {
    allowSupportAgent?: boolean;
    allowFinanceOfficer?: boolean;
    allowedRoles?: UserRole[];
  } = {}
): Promise<
  | { ok: true; session: SessionPayload; ipAddress: string }
  | { ok: false; status: number; error: string }
> {
  const bearer = req.headers.get("authorization");
  const token = bearer?.startsWith("Bearer ")
    ? bearer.slice(7).trim()
    : req.cookies.get(ADMIN_SESSION_COOKIE)?.value;

  if (!token) {
    return { ok: false, status: 401, error: "Authentication required" };
  }

  const payload = await verifyToken(token);
  if (
    !payload ||
    payload.type !== "admin_session" ||
    !isStaffRole(payload.role)
  ) {
    return { ok: false, status: 401, error: "Valid admin session required" };
  }

  let allowedRoles: UserRole[];
  if (options.allowedRoles && options.allowedRoles.length > 0) {
    allowedRoles = options.allowedRoles;
  } else {
    allowedRoles = ["SUPER_ADMIN"];
    if (options.allowSupportAgent) allowedRoles.push("SUPPORT_AGENT");
    if (options.allowFinanceOfficer) allowedRoles.push("FINANCE_OFFICER");
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      isActive: true,
      role: true,
      twoFactorEnabled: true,
    },
  });

  if (!user || !user.isActive) {
    return { ok: false, status: 401, error: "Account inactive or not found" };
  }

  if (!user.twoFactorEnabled || payload.twoFactorVerified !== true) {
    return { ok: false, status: 401, error: "2FA-verified session required" };
  }

  if (await isSessionRevoked(token, payload.sessionId)) {
    return { ok: false, status: 401, error: "Session has been revoked. Please sign in again." };
  }

  if (!allowedRoles.includes(user.role)) {
    return {
      ok: false,
      status: 403,
      error: `Forbidden: requires role ${allowedRoles.join(" or ")}`,
    };
  }

  return {
    ok: true,
    session: {
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      type: "admin_session",
      twoFactorVerified: Boolean(payload.twoFactorVerified),
      sessionId: payload.sessionId,
    },
    ipAddress: getClientIp(req),
  };
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "127.0.0.1";
}

export async function recordAuditLog(params: {
  adminId: string;
  targetUserId?: string | null;
  orderId?: string | null;
  action: string;
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
}) {
  return prisma.adminAuditLog.create({
    data: {
      adminId: params.adminId,
      targetUserId: params.targetUserId ?? null,
      orderId: params.orderId ?? null,
      action: params.action,
      reason: params.reason ?? null,
      metadata: params.metadata ?? undefined,
      ipAddress: params.ipAddress ?? null,
    },
  });
}
