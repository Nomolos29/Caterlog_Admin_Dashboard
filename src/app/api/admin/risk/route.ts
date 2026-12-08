import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [vendors, orders, failedWebhooks, openDisputes, pendingApprovals] =
    await Promise.all([
      prisma.vendor.findMany({
        select: {
          id: true,
          businessName: true,
          verificationStatus: true,
          trustLevel: true,
          settlementAccountName: true,
        },
      }),
      prisma.order.findMany({
        select: {
          vendorId: true,
          status: true,
          escrowStatus: true,
          totalAmountKobo: true,
          createdAt: true,
        },
      }),
      prisma.webhookEventLog.count({
        where: { OR: [{ status: "FAILED" }, { signatureValid: false }] },
      }),
      prisma.disputeCase.count({
        where: { status: { in: ["OPEN", "UNDER_REVIEW", "ESCALATED"] } },
      }),
      prisma.approvalRequest.count({ where: { status: "PENDING" } }),
    ]);

  const statsByVendor = new Map<
    string,
    { total: number; rto: number; frozen: number; gmvKobo: bigint }
  >();

  for (const o of orders) {
    const curr = statsByVendor.get(o.vendorId) ?? {
      total: 0,
      rto: 0,
      frozen: 0,
      gmvKobo: 0n,
    };
    curr.total += 1;
    if (o.status === "RETURN_TO_ORIGIN" || o.status === "CANCELLED") curr.rto += 1;
    if (o.escrowStatus === "FROZEN_DISPUTE") curr.frozen += 1;
    curr.gmvKobo += o.totalAmountKobo;
    statsByVendor.set(o.vendorId, curr);
  }

  const flags: Array<{
    severity: "HIGH" | "MEDIUM";
    type: string;
    title: string;
    detail: string;
    href: string;
  }> = [];

  for (const v of vendors) {
    const st = statsByVendor.get(v.id);
    if (!st) continue;
    const rtoRate = st.total >= 3 ? (st.rto / st.total) * 100 : 0;
    if (rtoRate >= 25) {
      flags.push({
        severity: "HIGH",
        type: "HIGH_RTO_RATE",
        title: `High RTO/Cancel Rate: ${v.businessName}`,
        detail: `${rtoRate.toFixed(0)}% (${st.rto}/${st.total} orders returned or cancelled)`,
        href: `/admin/users/${v.id}`,
      });
    }
    if (st.frozen >= 2) {
      flags.push({
        severity: "HIGH",
        type: "DISPUTE_CLUSTER",
        title: `Multiple Frozen Escrows: ${v.businessName}`,
        detail: `${st.frozen} orders currently frozen in dispute`,
        href: `/admin/orders?escrowStatus=FROZEN_DISPUTE`,
      });
    }
    if (v.verificationStatus !== "VERIFIED" && st.gmvKobo > 20_000_000n) {
      flags.push({
        severity: "MEDIUM",
        type: "UNVERIFIED_HIGH_GMV",
        title: `Unverified High-Volume Store: ${v.businessName}`,
        detail: `₦${koboToNairaNumber(st.gmvKobo).toLocaleString()} GMV without KYC verification`,
        href: `/admin/kyc`,
      });
    }
  }

  if (failedWebhooks > 0) {
    flags.push({
      severity: "HIGH",
      type: "WEBHOOK_FAILURES",
      title: `${failedWebhooks} Failed or Invalid-Signature Webhooks`,
      detail: "Review and replay failed payment/delivery webhooks in the Webhook Inspector.",
      href: `/admin/webhooks`,
    });
  }

  return NextResponse.json({
    summary: {
      highRiskCount: flags.filter((f) => f.severity === "HIGH").length,
      totalFlags: flags.length,
      openDisputes,
      pendingApprovals,
      failedWebhooks,
    },
    flags: flags.slice(0, 20),
  });
}
