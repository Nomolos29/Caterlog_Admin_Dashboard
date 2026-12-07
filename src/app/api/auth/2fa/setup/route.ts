import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE,
  PENDING_2FA_COOKIE,
  isStaffRole,
  verifyToken,
} from "@/lib/auth";
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateQrDataUrl,
  generateTotpSecret,
} from "@/lib/totp";

export async function POST(req: NextRequest) {
  try {
    const adminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const pendingToken = req.cookies.get(PENDING_2FA_COOKIE)?.value;
    const token = adminToken || pendingToken;

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in first before setting up 2FA." },
        { status: 401 }
      );
    }

    const payload = await verifyToken(token);
    if (
      !payload ||
      (payload.type !== "admin_session" && payload.type !== "pending_2fa") ||
      !isStaffRole(payload.role)
    ) {
      return NextResponse.json({ error: "Invalid staff session" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "User not found or inactive" }, { status: 404 });
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
      return NextResponse.json(
        { error: "2FA is already enabled on this account." },
        { status: 409 }
      );
    }

    let rawSecret: string;
    if (user.twoFactorSecret) {
      rawSecret = decryptSecret(user.twoFactorSecret);
    } else {
      rawSecret = generateTotpSecret();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          twoFactorSecret: encryptSecret(rawSecret),
          twoFactorEnabled: false,
        },
      });
    }

    const otpauthUri = buildOtpAuthUri({
      email: user.email,
      secret: rawSecret,
      issuer: "Caterlog Admin",
    });
    const qrDataUrl = await generateQrDataUrl(otpauthUri);

    return NextResponse.json({
      qrDataUrl,
      manualSecret: rawSecret,
      email: user.email,
    });
  } catch (error) {
    console.error("2FA setup error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Failed to initialize 2FA setup: ${error.message}`
            : "Failed to initialize 2FA setup",
      },
      { status: 500 }
    );
  }
}
