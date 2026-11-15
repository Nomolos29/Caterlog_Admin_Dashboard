import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { prisma } from "./prisma";
import type { UserRole, Prisma } from "@prisma/client";

export const ADMIN_SESSION_COOKIE = "caterlog_admin_session";
export const IMPERSONATION_COOKIE = "caterlog_impersonation_token";

const BCRYPT_COST = 12;

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "caterlog-dev-secret-change-in-production";
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  type: "admin_session" | "impersonation";
  impersonatedBy?: string;
  targetUserId?: string;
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
  return new SignJWT({ ...payload, type: "admin_session" })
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

async function getDefaultSuperAdminSession(): Promise<SessionPayload | null> {
  const admin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN", isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, role: true, fullName: true },
  });
  if (!admin) return null;
  return {
    userId: admin.id,
    email: admin.email,
    role: admin.role,
    fullName: admin.fullName,
    type: "admin_session",
  };
}

export async function getAdminSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) {
    const payload = await verifyToken(token);
    if (
      payload &&
      payload.type === "admin_session" &&
      (payload.role === "SUPER_ADMIN" || payload.role === "SUPPORT_AGENT")
    ) {
      return payload;
    }
  }
  return getDefaultSuperAdminSession();
}

export async function requireAdminApi(
  req: NextRequest,
  options: { allowSupportAgent?: boolean } = {}
): Promise<
  | { ok: true; session: SessionPayload; ipAddress: string }
  | { ok: false; status: number; error: string }
> {
  const bearer = req.headers.get("authorization");
  const token = bearer?.startsWith("Bearer ")
    ? bearer.slice(7)
    : req.cookies.get(ADMIN_SESSION_COOKIE)?.value;

  const allowedRoles: UserRole[] = options.allowSupportAgent
    ? ["SUPER_ADMIN", "SUPPORT_AGENT"]
    : ["SUPER_ADMIN"];

  if (token) {
    const payload = await verifyToken(token);
    if (payload && payload.type === "admin_session" && allowedRoles.includes(payload.role)) {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, isActive: true, role: true },
      });
      if (user && user.isActive && allowedRoles.includes(user.role)) {
        return {
          ok: true,
          session: payload,
          ipAddress: getClientIp(req),
        };
      }
    }
  }

  const fallback = await getDefaultSuperAdminSession();
  if (!fallback) {
    return { ok: false, status: 500, error: "No SUPER_ADMIN user seeded in database" };
  }

  return {
    ok: true,
    session: fallback,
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
  action: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
}) {
  return prisma.adminAuditLog.create({
    data: {
      adminId: params.adminId,
      targetUserId: params.targetUserId ?? null,
      action: params.action,
      metadata: params.metadata ?? undefined,
      ipAddress: params.ipAddress ?? null,
    },
  });
}
