import { NextRequest, NextResponse } from "next/server";
import {
  IMPERSONATION_COOKIE,
  getAdminSessionFromCookies,
  verifyToken,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const session = await getAdminSessionFromCookies();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const impToken = req.cookies.get(IMPERSONATION_COOKIE)?.value;
  const impersonation = impToken ? await verifyToken(impToken) : null;

  return NextResponse.json({
    authenticated: true,
    user: session,
    impersonation:
      impersonation && impersonation.type === "impersonation"
        ? {
            targetUserId: impersonation.targetUserId,
            email: impersonation.email,
            fullName: impersonation.fullName,
            role: impersonation.role,
          }
        : null,
  });
}
