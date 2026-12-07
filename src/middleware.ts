import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const ADMIN_SESSION_COOKIE = "caterlog_admin_session";
const STAFF_ROLES = new Set(["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"]);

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

async function hasValidAdminToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return (
      payload.type === "admin_session" &&
      payload.twoFactorVerified === true &&
      typeof payload.role === "string" &&
      STAFF_ROLES.has(payload.role)
    );
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const cookieToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;

  if (pathname === "/login") {
    if (await hasValidAdminToken(cookieToken)) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/admin")) {
    const bearer = req.headers.get("authorization");
    const token = bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : cookieToken;
    if (!(await hasValidAdminToken(token))) {
      return NextResponse.json(
        { error: "Admin authentication required" },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  if (pathname === "/" || pathname.startsWith("/admin")) {
    if (!(await hasValidAdminToken(cookieToken))) {
      const loginUrl = new URL("/login", req.url);
      if (pathname !== "/" && pathname !== "/admin") {
        loginUrl.searchParams.set("next", `${pathname}${search}`);
      }
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/admin/:path*", "/api/admin/:path*"],
};
