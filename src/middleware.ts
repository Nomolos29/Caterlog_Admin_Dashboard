import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const ADMIN_SESSION_COOKIE = "caterlog_admin_session";
const STAFF_ROLES = new Set(["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"]);

const ROUTE_ROLE_MAP: Array<{ prefix: string; roles: Set<string> }> = [
  { prefix: "/admin/treasury", roles: new Set(["SUPER_ADMIN", "FINANCE_OFFICER"]) },
  { prefix: "/admin/payouts", roles: new Set(["SUPER_ADMIN", "FINANCE_OFFICER"]) },
  { prefix: "/admin/kyc", roles: new Set(["SUPER_ADMIN", "FINANCE_OFFICER"]) },
  { prefix: "/admin/approvals", roles: new Set(["SUPER_ADMIN", "FINANCE_OFFICER"]) },
  { prefix: "/admin/channels", roles: new Set(["SUPER_ADMIN", "SUPPORT_AGENT"]) },
  { prefix: "/admin/logistics", roles: new Set(["SUPER_ADMIN", "SUPPORT_AGENT"]) },
  { prefix: "/admin/catalog", roles: new Set(["SUPER_ADMIN", "SUPPORT_AGENT"]) },
  { prefix: "/admin/impersonated", roles: new Set(["SUPER_ADMIN", "SUPPORT_AGENT"]) },
  { prefix: "/admin/safety", roles: new Set(["SUPER_ADMIN", "SUPPORT_AGENT"]) },
  { prefix: "/admin/lifecycle", roles: new Set(["SUPER_ADMIN"]) },
  { prefix: "/admin/broadcasts", roles: new Set(["SUPER_ADMIN"]) },
];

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

async function getValidAdminRole(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      payload.type === "admin_session" &&
      payload.twoFactorVerified === true &&
      typeof payload.role === "string" &&
      STAFF_ROLES.has(payload.role)
    ) {
      return payload.role;
    }
    return null;
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const cookieToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;

  if (pathname === "/login") {
    if (await getValidAdminRole(cookieToken)) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/admin")) {
    const bearer = req.headers.get("authorization");
    const token = bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : cookieToken;
    if (!(await getValidAdminRole(token))) {
      return NextResponse.json(
        { error: "Admin authentication required" },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  if (pathname === "/" || pathname.startsWith("/admin")) {
    const role = await getValidAdminRole(cookieToken);
    if (!role) {
      const loginUrl = new URL("/login", req.url);
      if (pathname !== "/" && pathname !== "/admin") {
        loginUrl.searchParams.set("next", `${pathname}${search}`);
      }
      return NextResponse.redirect(loginUrl);
    }

    // Route-level RBAC enforcement
    for (const rule of ROUTE_ROLE_MAP) {
      if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
        if (!rule.roles.has(role)) {
          return NextResponse.redirect(new URL("/admin?forbidden=1", req.url));
        }
        break;
      }
    }

    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/admin/:path*", "/api/admin/:path*"],
};
