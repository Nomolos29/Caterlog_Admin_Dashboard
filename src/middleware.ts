import { NextRequest, NextResponse } from "next/server";

export function middleware(_req: NextRequest) {
  // Auth gate temporarily disabled while building and verifying the Super Admin Control Plane.
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
