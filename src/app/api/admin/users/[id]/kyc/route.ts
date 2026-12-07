import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await req.json();
  const submissionId = String(body.submissionId ?? "");
  const decision = String(body.decision ?? "").toUpperCase(); // VERIFIED | REJECTED
  const reviewerNotes = String(body.reviewerNotes ?? "").trim();

  if (decision !== "VERIFIED" && decision !== "REJECTED") {
    return NextResponse.json(
      { error: "decision must be VERIFIED or REJECTED" },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (submissionId) {
    const sub = await prisma.vendorKycSubmission.update({
      where: { id: submissionId },
      data: {
        status: decision,
        reviewerNotes: reviewerNotes || null,
        reviewedAt: new Date(),
      },
    });

    await prisma.vendor.update({
      where: { id: sub.vendorId },
      data: {
        verificationStatus: decision,
        verifiedAt: decision === "VERIFIED" ? new Date() : null,
      },
    });
  }

  await prisma.user.update({
    where: { id },
    data: {
      kycStatus: decision,
      isVerified: decision === "VERIFIED",
      kycReviewedAt: new Date(),
      kycReviewerNotes: reviewerNotes || null,
    },
  });
  await prisma.users.updateMany({
    where: { userId: id },
    data: {
      kycStatus: decision,
      isVerified: decision === "VERIFIED",
    },
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: id,
    action: decision === "VERIFIED" ? "KYC_VERIFIED" : "KYC_REJECTED",
    ipAddress: auth.ipAddress,
    metadata: { submissionId: submissionId || null, reviewerNotes },
  });

  return NextResponse.json({ ok: true, decision });
}
