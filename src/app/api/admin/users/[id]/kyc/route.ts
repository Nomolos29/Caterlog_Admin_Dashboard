import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { notifyVendor, resolvePlatformOrStaffUser } from "@/lib/platform-user";
import { verifyBusinessIdentity } from "@/lib/integrations/kyc-provider";
import { resolveBankAccount } from "@/lib/integrations/monnify";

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
  const action = String(body.action ?? "").toUpperCase();
  const submissionId = String(body.submissionId ?? "");
  const decision = String(body.decision ?? "").toUpperCase();
  const reviewerNotes = String(body.reviewerNotes ?? "").trim();

  const target = await resolvePlatformOrStaffUser(id);
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Automated external KYC & bank account resolution check
  if (action === "AUTO_VERIFY") {
    const vendor = target.vendorId
      ? await prisma.vendor.findUnique({ where: { id: target.vendorId } })
      : null;
    const identityCheck = await verifyBusinessIdentity({
      cacNumber: body.cacNumber ?? vendor?.cacNumber ?? null,
      bvn: body.bvn ?? null,
      nin: body.nin ?? null,
    });
    const bankCheck =
      vendor?.settlementAccountNum && vendor?.settlementBankCode
        ? await resolveBankAccount({
            accountNumber: vendor.settlementAccountNum,
            bankCode: vendor.settlementBankCode,
          })
        : null;

    if (submissionId && identityCheck.ok) {
      await prisma.vendorKycSubmission.update({
        where: { id: submissionId },
        data: {
          bvnVerified: Boolean(identityCheck.bvnVerified),
          ninVerified: Boolean(identityCheck.ninVerified),
          providerVerificationRef: identityCheck.providerRef ?? null,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      identityCheck,
      bankCheck,
    });
  }

  if (decision !== "VERIFIED" && decision !== "REJECTED") {
    return NextResponse.json(
      { error: "decision must be VERIFIED or REJECTED" },
      { status: 400 }
    );
  }

  let vendorIdToUpdate = target.vendorId;

  if (submissionId) {
    const sub = await prisma.vendorKycSubmission.update({
      where: { id: submissionId },
      data: {
        status: decision,
        reviewerNotes: reviewerNotes || null,
        reviewedAt: new Date(),
      },
    });
    vendorIdToUpdate = sub.vendorId;
  }

  if (vendorIdToUpdate) {
    const existingVendor = await prisma.vendor.findUnique({
      where: { id: vendorIdToUpdate },
      select: { trustLevel: true },
    });
    await prisma.vendor.update({
      where: { id: vendorIdToUpdate },
      data: {
        verificationStatus: decision,
        verifiedAt: decision === "VERIFIED" ? new Date() : null,
        ...(decision === "VERIFIED" && (existingVendor?.trustLevel ?? 0) < 1
          ? { trustLevel: 1 }
          : {}),
        updatedAt: new Date(),
      },
    });

    await notifyVendor({
      vendorId: vendorIdToUpdate,
      category: "KYC",
      title: decision === "VERIFIED" ? "KYC Approved — Trust Level 1 Unlocked" : "KYC Verification Rejected",
      message:
        decision === "VERIFIED"
          ? "Your business verification has been approved! Your payouts now unlock upon courier pickup."
          : `Your KYC submission was rejected. ${reviewerNotes || "Please review and resubmit your documents."}`,
    });
  }

  if (target.legacyUserId) {
    await prisma.user.update({
      where: { id: target.legacyUserId },
      data: {
        kycStatus: decision,
        isVerified: decision === "VERIFIED",
        kycReviewedAt: new Date(),
        kycReviewerNotes: reviewerNotes || null,
        ...(decision === "VERIFIED" ? { trustLevel: Math.max(target.trustLevel, 1) } : {}),
      },
    });
    await prisma.users.updateMany({
      where: { userId: target.legacyUserId },
      data: {
        kycStatus: decision,
        isVerified: decision === "VERIFIED",
      },
    });
  }

  await recordAuditLog({
    adminId: auth.session.userId,
    targetUserId: target.legacyUserId,
    action: decision === "VERIFIED" ? "KYC_VERIFIED" : "KYC_REJECTED",
    reason: reviewerNotes || null,
    ipAddress: auth.ipAddress,
    metadata: {
      submissionId: submissionId || null,
      vendorId: vendorIdToUpdate,
      accountUserId: target.accountUserId,
      reviewerNotes,
    },
  });

  return NextResponse.json({ ok: true, decision });
}
