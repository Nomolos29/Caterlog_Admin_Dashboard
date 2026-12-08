import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  IMPERSONATION_COOKIE,
  PENDING_2FA_COOKIE,
  getAdminSessionFromCookies,
  getClientIp,
  recordAuditLog,
  revokeAdminSessionByToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (token) {
    await revokeAdminSessionByToken(token);
  }

  const session = await getAdminSessionFromCookies();
  if (session) {
    await recordAuditLog({
      adminId: session.userId,
      action: "ADMIN_LOGOUT",
      ipAddress: getClientIp(req),
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_SESSION_COOKIE);
  res.cookies.delete(PENDING_2FA_COOKIE);
  res.cookies.delete(IMPERSONATION_COOKIE);
  return res;
}
