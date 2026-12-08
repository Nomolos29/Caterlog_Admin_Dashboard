import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, requireAdminApi } from "@/lib/auth";
import { notifyVendor } from "@/lib/platform-user";
import type { VerificationStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const status = (req.nextUrl.searchParams.get("status") ?? "").trim() as
    | VerificationStatus
    | "";

  const [formalSubmissions, vendors] = await Promise.all([
    prisma.vendorKycSubmission.findMany({
      orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
      include: {
        Vendor: {
          select: {
            id: true,
            businessName: true,
            slug: true,
            whatsappPhone: true,
            verificationStatus: true,
            monnifySubAccountCode: true,
          },
        },
      },
    }),
    prisma.vendor.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        businessName: true,
        slug: true,
        whatsappPhone: true,
        verificationStatus: true,
        monnifySubAccountCode: true,
        cacNumber: true,
        tinNumber: true,
        baseCity: true,
        baseState: true,
        settlementBankCode: true,
        settlementBankName: true,
        settlementAccountNum: true,
        settlementAccountName: true,
        createdAt: true,
        verifiedAt: true,
      },
    }),
  ]);

  const vendorIdsWithFormal = new Set(formalSubmissions.map((s) => s.vendorId));

  // Include vendors whose verificationStatus is set directly on Vendor even if no VendorKycSubmission row exists yet
  const synthesizedFromVendors = vendors
    .filter((v) => !vendorIdsWithFormal.has(v.id))
    .map((v) => ({
      id: `vendor:${v.id}`,
      businessName: v.businessName,
      cacNumber: v.cacNumber ?? "Not submitted",
      tinNumber: v.tinNumber,
      businessAddress:
        v.baseCity || v.baseState
          ? `${v.baseCity ?? ""}${v.baseCity && v.baseState ? ", " : ""}${v.baseState ?? ""}`
          : null,
      businessCategory: null,
      bankCode: v.settlementBankCode ?? "—",
      bankName: v.settlementBankName,
      accountNumber: v.settlementAccountNum ?? "—",
      resolvedAccountName: v.settlementAccountName ?? v.businessName,
      cacDocumentUploaded: Boolean(v.cacNumber),
      idDocumentUploaded: Boolean(v.cacNumber),
      status: v.verificationStatus,
      reviewerNotes: null,
      submittedAt: v.createdAt,
      reviewedAt: v.verifiedAt,
      Vendor: {
        id: v.id,
        businessName: v.businessName,
        slug: v.slug,
        whatsappPhone: v.whatsappPhone,
        verificationStatus: v.verificationStatus,
        monnifySubAccountCode: v.monnifySubAccountCode,
      },
    }));

  const all = [...formalSubmissions, ...synthesizedFromVendors];
  const filtered = status ? all.filter((s) => s.status === status) : all;

  const summary = {
    pending: all.filter((s) => s.status === "PENDING_REVIEW").length,
    verified: all.filter((s) => s.status === "VERIFIED").length,
    rejected: all.filter((s) => s.status === "REJECTED").length,
  };

  return NextResponse.json({ summary, submissions: filtered });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const submissionId = String(body.submissionId ?? "");
  const decision = String(body.decision ?? "").toUpperCase();
  const reviewerNotes = String(body.reviewerNotes ?? "").trim();

  if (!submissionId || (decision !== "VERIFIED" && decision !== "REJECTED")) {
    return NextResponse.json(
      { error: "submissionId and decision (VERIFIED | REJECTED) are required" },
      { status: 400 }
    );
  }

  let vendorId: string;
  let businessName: string;

  if (submissionId.startsWith("vendor:")) {
    vendorId = submissionId.slice("vendor:".length);
    const existing = await prisma.vendor.findUnique({
      where: { id: vendorId },
      select: { trustLevel: true },
    });
    const updatedVendor = await prisma.vendor.update({
      where: { id: vendorId },
      data: {
        verificationStatus: decision,
        verifiedAt: decision === "VERIFIED" ? new Date() : null,
        ...(decision === "VERIFIED" && (existing?.trustLevel ?? 0) < 1
          ? { trustLevel: 1 }
          : {}),
        updatedAt: new Date(),
      },
      select: { id: true, businessName: true },
    });
    businessName = updatedVendor.businessName;
  } else {
    const sub = await prisma.vendorKycSubmission.update({
      where: { id: submissionId },
      data: {
        status: decision,
        reviewerNotes: reviewerNotes || null,
        reviewedAt: new Date(),
      },
      include: { Vendor: { select: { id: true, businessName: true, trustLevel: true } } },
    });
    vendorId = sub.vendorId;
    businessName = sub.businessName;

    await prisma.vendor.update({
      where: { id: sub.vendorId },
      data: {
        verificationStatus: decision,
        verifiedAt: decision === "VERIFIED" ? new Date() : null,
        ...(decision === "VERIFIED" && sub.Vendor.trustLevel < 1
          ? { trustLevel: 1 }
          : {}),
        updatedAt: new Date(),
      },
    });
  }

  await notifyVendor({
    vendorId,
    category: "KYC",
    title:
      decision === "VERIFIED"
        ? "KYC Approved — Trust Level 1 Unlocked"
        : "KYC Verification Rejected",
    message:
      decision === "VERIFIED"
        ? "Your business verification was approved. Payouts now unlock upon courier pickup."
        : `Your KYC verification was rejected. ${reviewerNotes || "Please resubmit valid documents."}`,
  });

  await recordAuditLog({
    adminId: auth.session.userId,
    action: decision === "VERIFIED" ? "KYC_VERIFIED" : "KYC_REJECTED",
    reason: reviewerNotes || `KYC ${decision} from Compliance Queue`,
    ipAddress: auth.ipAddress,
    metadata: { submissionId, vendorId, businessName },
  });

  return NextResponse.json({ ok: true, decision });
}
