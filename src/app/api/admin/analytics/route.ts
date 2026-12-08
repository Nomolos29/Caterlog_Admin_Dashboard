import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminApi } from "@/lib/auth";
import { koboToNairaNumber } from "@/lib/money";
import { isMonnifyConfigured } from "@/lib/integrations/monnify";

const PAID_STATUSES = new Set([
  "PAID",
  "PROCESSING",
  "OUT_FOR_DELIVERY",
  "FULFILLED",
  "DELIVERED",
]);

function getRangeWindow(range: string): { since: Date | null; prevSince: Date | null } {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (range === "7d") {
    return { since: new Date(now - 7 * day), prevSince: new Date(now - 14 * day) };
  }
  if (range === "30d") {
    return { since: new Date(now - 30 * day), prevSince: new Date(now - 60 * day) };
  }
  if (range === "90d") {
    return { since: new Date(now - 90 * day), prevSince: new Date(now - 180 * day) };
  }
  return { since: null, prevSince: null };
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, {
    allowedRoles: ["SUPER_ADMIN", "FINANCE_OFFICER", "SUPPORT_AGENT"],
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const range = req.nextUrl.searchParams.get("range") ?? "30d";
  const { since, prevSince } = getRangeWindow(range);
  const dateFilter = since ? { gte: since } : undefined;

  const dbStart = Date.now();
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const [
    settings,
    orders,
    prevOrders,
    chatSessionCount,
    invoiceCount,
    payoutAgg,
    subInvoiceAgg,
    treasuryConversions,
    vendors,
    disputes,
    webhooksTotal,
    webhooksFailed,
    outOfStockProducts,
    storageCounts,
    sixMonthOrders,
    sixMonthUsers,
    customersAgg,
    refundsAgg,
    payoutStatusCounts,
    staff2faCounts,
    auditLogCount,
    blacklistCount,
    totalProductsCount,
    resellerListingsCount,
    marketBoostCount,
  ] = await Promise.all([
    prisma.platformSetting.upsert({
      where: { id: "default" },
      update: {},
      create: { id: "default" },
    }),
    prisma.order.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: {
        id: true,
        vendorId: true,
        channel: true,
        status: true,
        escrowStatus: true,
        isDropship: true,
        totalAmountKobo: true,
        amountPaidKobo: true,
        platformFeeKobo: true,
        courierProvider: true,
        createdAt: true,
        paidAt: true,
        fulfilledAt: true,
      },
    }),
    prevSince && since
      ? prisma.order.findMany({
          where: { createdAt: { gte: prevSince, lt: since } },
          select: { status: true, totalAmountKobo: true, amountPaidKobo: true },
        })
      : Promise.resolve([]),
    prisma.chatSession.count({
      where: dateFilter ? { updatedAt: dateFilter } : undefined,
    }),
    prisma.paymentInvoice.count({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
    }),
    prisma.payoutWithdrawal.aggregate({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      _sum: { amountKobo: true, feeKobo: true, netAmountKobo: true },
      _count: { id: true },
    }),
    prisma.subscriptionInvoice.aggregate({
      where: { status: "PAID", ...(dateFilter ? { paidAt: dateFilter } : {}) },
      _sum: { amountNgnKobo: true },
      _count: { id: true },
    }),
    prisma.treasuryConversion.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: { ngnAmountKobo: true, usdtAmount: true, fxRate: true },
    }),
    prisma.vendor.findMany({
      select: {
        id: true,
        businessName: true,
        slug: true,
        role: true,
        verificationStatus: true,
        trustLevel: true,
        whatsappStatus: true,
        whatsappPhoneId: true,
        copilotMode: true,
        baseState: true,
        storePaused: true,
      },
    }),
    prisma.disputeCase.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      select: { vendorId: true, status: true },
    }),
    prisma.webhookEventLog.count({
      where: dateFilter ? { receivedAt: dateFilter } : undefined,
    }),
    prisma.webhookEventLog.count({
      where: {
        ...(dateFilter ? { receivedAt: dateFilter } : {}),
        OR: [{ status: "FAILED" }, { signatureValid: false }],
      },
    }),
    prisma.product.count({ where: { isActive: true, stockTotal: { lte: 0 } } }),
    Promise.all([
      prisma.chatMessage.count(),
      prisma.webhookEventLog.count(),
      prisma.commerceEvent.count(),
      prisma.vendorAuthSession.count(),
      prisma.mediaAsset.count(),
    ]),
    prisma.order.findMany({
      where: { createdAt: { gte: sixMonthsAgo } },
      select: { createdAt: true, status: true, totalAmountKobo: true, amountPaidKobo: true },
    }),
    prisma.accountUser.findMany({
      where: { createdAt: { gte: sixMonthsAgo } },
      select: { createdAt: true },
    }),
    Promise.all([
      prisma.customer.count(),
      prisma.customer.count({ where: { totalOrdersCount: { gte: 2 } } }),
    ]),
    prisma.orderRefund.aggregate({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      _sum: { amountKobo: true },
      _count: { id: true },
    }),
    prisma.payoutWithdrawal.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    Promise.all([
      prisma.user.count({
        where: { role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] }, isActive: true },
      }),
      prisma.user.count({
        where: {
          role: { in: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"] },
          isActive: true,
          twoFactorEnabled: true,
        },
      }),
    ]),
    prisma.adminAuditLog.count(),
    prisma.platformBlacklist.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.resellerProductListing.count({ where: { isActive: true } }),
    prisma.marketBoostListing.findMany({
      where: { isPublished: true },
      select: { subscriptionPlan: true },
    }),
  ]);

  const dbLatencyMs = Date.now() - dbStart;
  const feeBps = BigInt(settings.platformFeeBps ?? 150);

  // 1. Financial Unit Economics & Escrow Aging
  let gmvKobo = 0n;
  let splitFeeKobo = 0n;
  let directGmvKobo = 0n;
  let dropshipGmvKobo = 0n;
  let paidOrdersCount = 0;
  let deliveredOrdersCount = 0;
  let rtoOrdersCount = 0;

  const escrowAging = {
    bucket0to3dNaira: 0,
    bucket4to7dNaira: 0,
    bucket8to14dNaira: 0,
    bucketOver14dNaira: 0,
    totalHeldNaira: 0,
  };

  // Channel Attribution
  const channelMap = new Map<
    string,
    { channel: string; orders: number; paidOrders: number; gmvNaira: number }
  >();

  // Courier SLA Scorecard
  const courierMap = new Map<
    string,
    {
      provider: string;
      shipments: number;
      delivered: number;
      rto: number;
      transitHoursSum: number;
      transitCount: number;
    }
  >();

  // Vendor stats for Health Score (0-100)
  const vendorOrderStats = new Map<
    string,
    { total: number; delivered: number; rto: number; frozen: number; gmvNaira: number }
  >();

  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  for (const o of orders) {
    const baseKobo = o.amountPaidKobo > 0n ? o.amountPaidKobo : o.totalAmountKobo;
    const baseNaira = koboToNairaNumber(baseKobo);
    const isPaid = PAID_STATUSES.has(o.status);

    // Channel stats
    const ch = channelMap.get(o.channel) ?? {
      channel: o.channel,
      orders: 0,
      paidOrders: 0,
      gmvNaira: 0,
    };
    ch.orders += 1;
    if (isPaid) {
      ch.paidOrders += 1;
      ch.gmvNaira += baseNaira;
      paidOrdersCount += 1;
      gmvKobo += baseKobo;
      const fee = o.platformFeeKobo !== null ? o.platformFeeKobo : (baseKobo * feeBps) / 10000n;
      splitFeeKobo += fee;
      if (o.isDropship) dropshipGmvKobo += baseKobo;
      else directGmvKobo += baseKobo;
    }
    channelMap.set(o.channel, ch);

    if (o.status === "DELIVERED" || o.status === "FULFILLED") deliveredOrdersCount += 1;
    if (o.status === "RETURN_TO_ORIGIN" || o.status === "CANCELLED") rtoOrdersCount += 1;

    // Escrow aging
    if (o.escrowStatus === "HELD" || o.escrowStatus === "FROZEN_DISPUTE") {
      const ageDays = (nowMs - o.createdAt.getTime()) / dayMs;
      escrowAging.totalHeldNaira += baseNaira;
      if (ageDays <= 3) escrowAging.bucket0to3dNaira += baseNaira;
      else if (ageDays <= 7) escrowAging.bucket4to7dNaira += baseNaira;
      else if (ageDays <= 14) escrowAging.bucket8to14dNaira += baseNaira;
      else escrowAging.bucketOver14dNaira += baseNaira;
    }

    // Courier SLA
    const provider = (o.courierProvider || "SELF_OR_UNASSIGNED").toUpperCase();
    if (isPaid || o.status === "RETURN_TO_ORIGIN") {
      const cm = courierMap.get(provider) ?? {
        provider,
        shipments: 0,
        delivered: 0,
        rto: 0,
        transitHoursSum: 0,
        transitCount: 0,
      };
      cm.shipments += 1;
      if (o.status === "DELIVERED" || o.status === "FULFILLED") {
        cm.delivered += 1;
        if (o.paidAt && o.fulfilledAt) {
          const hrs = Math.max(
            0.5,
            (o.fulfilledAt.getTime() - o.paidAt.getTime()) / (60 * 60 * 1000)
          );
          cm.transitHoursSum += hrs;
          cm.transitCount += 1;
        }
      }
      if (o.status === "RETURN_TO_ORIGIN") cm.rto += 1;
      courierMap.set(provider, cm);
    }

    // Vendor stats
    const vs = vendorOrderStats.get(o.vendorId) ?? {
      total: 0,
      delivered: 0,
      rto: 0,
      frozen: 0,
      gmvNaira: 0,
    };
    vs.total += 1;
    if (o.status === "DELIVERED" || o.status === "FULFILLED") vs.delivered += 1;
    if (o.status === "RETURN_TO_ORIGIN" || o.status === "CANCELLED") vs.rto += 1;
    if (o.escrowStatus === "FROZEN_DISPUTE") vs.frozen += 1;
    if (isPaid) vs.gmvNaira += baseNaira;
    vendorOrderStats.set(o.vendorId, vs);
  }

  // Previous period GMV delta
  let prevGmvKobo = 0n;
  for (const po of prevOrders) {
    if (PAID_STATUSES.has(po.status)) {
      prevGmvKobo += po.amountPaidKobo > 0n ? po.amountPaidKobo : po.totalAmountKobo;
    }
  }
  const gmvNaira = koboToNairaNumber(gmvKobo);
  const prevGmvNaira = koboToNairaNumber(prevGmvKobo);
  const gmvDeltaPct =
    prevGmvNaira > 0
      ? Number((((gmvNaira - prevGmvNaira) / prevGmvNaira) * 100).toFixed(1))
      : null;

  const splitRevenueNaira = koboToNairaNumber(splitFeeKobo);
  const subRevenueNaira = koboToNairaNumber(subInvoiceAgg._sum.amountNgnKobo ?? 0n);
  const payoutFeesNaira = koboToNairaNumber(payoutAgg._sum.feeKobo ?? 0n);
  const grossPlatformRevenueNaira = splitRevenueNaira + subRevenueNaira;
  const netPlatformRevenueNaira = Math.max(0, grossPlatformRevenueNaira - payoutFeesNaira);
  const effectiveTakeRatePct =
    gmvNaira > 0 ? Number(((grossPlatformRevenueNaira / gmvNaira) * 100).toFixed(2)) : 0;

  // FX Spread
  const avgSweptFx =
    treasuryConversions.length > 0
      ? Number(
          (
            treasuryConversions.reduce((acc, c) => acc + c.fxRate, 0) /
            treasuryConversions.length
          ).toFixed(2)
        )
      : null;

  // Vendor Health Score (0–100)
  const disputeByVendor = new Map<string, number>();
  for (const d of disputes) {
    disputeByVendor.set(d.vendorId, (disputeByVendor.get(d.vendorId) ?? 0) + 1);
  }

  const vendorScores = vendors
    .map((v) => {
      const st = vendorOrderStats.get(v.id) ?? {
        total: 0,
        delivered: 0,
        rto: 0,
        frozen: 0,
        gmvNaira: 0,
      };
      const dispCount = disputeByVendor.get(v.id) ?? 0;
      const rtoPct = st.total > 0 ? Math.round((st.rto / st.total) * 100) : 0;
      const fulfillmentPct = st.total > 0 ? Math.round((st.delivered / st.total) * 100) : 100;

      let score = 50;
      if (v.verificationStatus === "VERIFIED") score += 20;
      if (v.whatsappPhoneId && v.whatsappStatus !== "TOKEN_EXPIRED") score += 10;
      if (st.total >= 5) score += 10;
      score += Math.round((fulfillmentPct / 100) * 10);
      score -= Math.min(35, Math.round(rtoPct * 0.8));
      score -= Math.min(25, dispCount * 8 + st.frozen * 6);
      if (v.storePaused) score -= 15;
      score = Math.max(0, Math.min(100, score));

      let recommendation = "HEALTHY";
      if (score >= 85 && v.trustLevel < 2 && st.total >= 5) recommendation = "PROMOTE_TO_L2";
      else if (score >= 70 && v.trustLevel === 0 && v.verificationStatus === "VERIFIED")
        recommendation = "PROMOTE_TO_L1";
      else if (score < 45) recommendation = "AT_RISK_REVIEW";

      return {
        vendorId: v.id,
        businessName: v.businessName,
        state: v.baseState ?? "—",
        trustLevel: v.trustLevel,
        kycStatus: v.verificationStatus,
        orders: st.total,
        gmvNaira: st.gmvNaira,
        rtoPct,
        disputes: dispCount,
        score,
        recommendation,
      };
    })
    .sort((a, b) => b.gmvNaira - a.gmvNaira || b.score - a.score)
    .slice(0, 20);

  // Funnel
  const totalOrdersCreated = orders.length;
  const funnel = [
    { step: "WhatsApp / Chat Sessions", count: Math.max(chatSessionCount, totalOrdersCreated) },
    { step: "Orders Created", count: totalOrdersCreated },
    { step: "Payment Invoices Issued", count: Math.max(invoiceCount, paidOrdersCount) },
    { step: "Orders Paid", count: paidOrdersCount },
    { step: "Delivered / Fulfilled", count: deliveredOrdersCount },
  ];

  // Courier Scorecard
  const courierScorecard = Array.from(courierMap.values())
    .map((c) => ({
      provider: c.provider,
      shipments: c.shipments,
      deliveredPct: c.shipments > 0 ? Math.round((c.delivered / c.shipments) * 100) : 0,
      rtoPct: c.shipments > 0 ? Math.round((c.rto / c.shipments) * 100) : 0,
      avgTransitHours:
        c.transitCount > 0 ? Number((c.transitHoursSum / c.transitCount).toFixed(1)) : null,
    }))
    .sort((a, b) => b.shipments - a.shipments);

  // Automated Plain-English Executive Diagnostics
  const insights: Array<{ severity: "INFO" | "WARN" | "CRITICAL"; text: string }> = [];
  const webhookSuccessPct =
    webhooksTotal > 0
      ? Number((((webhooksTotal - webhooksFailed) / webhooksTotal) * 100).toFixed(1))
      : 100;

  if (escrowAging.bucketOver14dNaira > 0) {
    insights.push({
      severity: "CRITICAL",
      text: `₦${escrowAging.bucketOver14dNaira.toLocaleString()} has been stuck in Escrow for over 14 days — review frozen disputes and stalled deliveries immediately.`,
    });
  }
  if (webhooksFailed > 0) {
    insights.push({
      severity: "WARN",
      text: `${webhooksFailed} webhook event(s) failed or had invalid signatures (${webhookSuccessPct}% success rate). Inspect and replay them in Webhook DLQ.`,
    });
  }
  if (outOfStockProducts > 0) {
    insights.push({
      severity: "WARN",
      text: `${outOfStockProducts} active product SKU(s) are currently out of stock (0 inventory), potentially causing lost dropshipper & buyer conversions.`,
    });
  }
  const atRiskVendors = vendorScores.filter((v) => v.recommendation === "AT_RISK_REVIEW").length;
  if (atRiskVendors > 0) {
    insights.push({
      severity: "WARN",
      text: `${atRiskVendors} merchant(s) scored below 45/100 on Vendor Health due to elevated RTO/disputes — consider Trust Level review or support intervention.`,
    });
  }
  const promoCandidates = vendorScores.filter((v) => v.recommendation === "PROMOTE_TO_L2").length;
  if (promoCandidates > 0) {
    insights.push({
      severity: "INFO",
      text: `${promoCandidates} high-performing verified merchant(s) qualify for Trust Level 2 (Instant Split Payouts).`,
    });
  }
  if (insights.length === 0) {
    insights.push({
      severity: "INFO",
      text: `Platform health is nominal: DB latency ${dbLatencyMs}ms, webhook success ${webhookSuccessPct}%, and zero critical escrow bottlenecks.`,
    });
  }

  // --- MACRO / INVESTOR & BANK DUE-DILIGENCE METRICS ---
  const daysInRange = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : 365;
  const annualizationFactor = 365 / daysInRange;
  const annualizedGmvNaira = Math.round(gmvNaira * annualizationFactor);
  const annualizedRevenueNaira = Math.round(grossPlatformRevenueNaira * annualizationFactor);

  // SaaS MRR from active MarketBoost / Subscription tiers
  let estimatedMrrUsd = 0;
  for (const mb of marketBoostCount) {
    const plan = (mb.subscriptionPlan || "").toUpperCase();
    if (plan.includes("PRO") || plan.includes("CONCIERGE")) estimatedMrrUsd += settings.proConciergeTierUsd;
    else if (plan.includes("GROWTH")) estimatedMrrUsd += settings.growthTierUsd;
    else if (plan.includes("STANDARD")) estimatedMrrUsd += settings.standardTierUsd;
    else estimatedMrrUsd += settings.resellerTierUsd;
  }
  const estimatedMrrNaira = Math.round(estimatedMrrUsd * settings.ngnUsdtRate);
  const estimatedArrUsd = Math.round(estimatedMrrUsd * 12);

  // 6-Month MoM Growth Series
  const monthlyMap = new Map<
    string,
    { month: string; gmvNaira: number; orders: number; newUsers: number }
  >();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthlyMap.set(key, { month: key, gmvNaira: 0, orders: 0, newUsers: 0 });
  }
  for (const o of sixMonthOrders) {
    const key = `${o.createdAt.getFullYear()}-${String(o.createdAt.getMonth() + 1).padStart(2, "0")}`;
    const b = monthlyMap.get(key);
    if (b) {
      b.orders += 1;
      if (PAID_STATUSES.has(o.status)) {
        b.gmvNaira += koboToNairaNumber(
          o.amountPaidKobo > 0n ? o.amountPaidKobo : o.totalAmountKobo
        );
      }
    }
  }
  for (const u of sixMonthUsers) {
    const key = `${u.createdAt.getFullYear()}-${String(u.createdAt.getMonth() + 1).padStart(2, "0")}`;
    const b = monthlyMap.get(key);
    if (b) b.newUsers += 1;
  }

  // Marketplace Concentration Risk (Top 5 & Top 10 Vendor GMV %)
  const sortedVendorGmvs = Array.from(vendorOrderStats.values())
    .map((v) => v.gmvNaira)
    .sort((a, b) => b - a);
  const top5Gmv = sortedVendorGmvs.slice(0, 5).reduce((a, b) => a + b, 0);
  const top10Gmv = sortedVendorGmvs.slice(0, 10).reduce((a, b) => a + b, 0);
  const top5ConcentrationPct =
    gmvNaira > 0 ? Number(((top5Gmv / gmvNaira) * 100).toFixed(1)) : 0;
  const top10ConcentrationPct =
    gmvNaira > 0 ? Number(((top10Gmv / gmvNaira) * 100).toFixed(1)) : 0;

  // Active merchants & ARPM & Repeat Buyer Rate
  const activeMerchantsCount = vendorOrderStats.size;
  const avgGmvPerActiveMerchantNaira =
    activeMerchantsCount > 0 ? Math.round(gmvNaira / activeMerchantsCount) : 0;
  const arpmNaira =
    activeMerchantsCount > 0 ? Math.round(grossPlatformRevenueNaira / activeMerchantsCount) : 0;
  const totalBuyers = customersAgg[0];
  const repeatBuyers = customersAgg[1];
  const repeatBuyerRatePct =
    totalBuyers > 0 ? Number(((repeatBuyers / totalBuyers) * 100).toFixed(1)) : 0;

  // Bank & Compliance Due-Diligence Metrics
  const verifiedVendors = vendors.filter((v) => v.verificationStatus === "VERIFIED");
  const verifiedVendorIds = new Set(verifiedVendors.map((v) => v.id));
  let kycVerifiedGmvNaira = 0;
  for (const [vid, st] of vendorOrderStats.entries()) {
    if (verifiedVendorIds.has(vid)) kycVerifiedGmvNaira += st.gmvNaira;
  }
  const kycGmvCoveragePct =
    gmvNaira > 0 ? Number(((kycVerifiedGmvNaira / gmvNaira) * 100).toFixed(1)) : 0;
  const kycStoreCoveragePct =
    vendors.length > 0 ? Number(((verifiedVendors.length / vendors.length) * 100).toFixed(1)) : 0;

  const refundedNaira = koboToNairaNumber(refundsAgg._sum.amountKobo ?? 0n);
  const refundRatePct =
    gmvNaira > 0 ? Number(((refundedNaira / gmvNaira) * 100).toFixed(2)) : 0;
  const totalPayoutRows = payoutStatusCounts.reduce((a, b) => a + b._count._all, 0);
  const failedPayoutRows = payoutStatusCounts
    .filter((p) => p.status === "FAILED")
    .reduce((a, b) => a + b._count._all, 0);
  const payoutSuccessPct =
    totalPayoutRows > 0
      ? Number((((totalPayoutRows - failedPayoutRows) / totalPayoutRows) * 100).toFixed(1))
      : 100;

  const staffTotal = staff2faCounts[0];
  const staff2faEnabled = staff2faCounts[1];
  const staff2faCompliancePct =
    staffTotal > 0 ? Math.round((staff2faEnabled / staffTotal) * 100) : 100;

  // Geographic Footprint (Top States by Vendors & GMV)
  const geoMap = new Map<string, { state: string; vendors: number; orders: number; gmvNaira: number }>();
  for (const v of vendors) {
    const state = (v.baseState || "Unspecified").trim();
    const g = geoMap.get(state) ?? { state, vendors: 0, orders: 0, gmvNaira: 0 };
    const st = vendorOrderStats.get(v.id);
    g.vendors += 1;
    g.orders += st?.total ?? 0;
    g.gmvNaira += st?.gmvNaira ?? 0;
    geoMap.set(state, g);
  }
  const geographicFootprint = Array.from(geoMap.values())
    .sort((a, b) => b.gmvNaira - a.gmvNaira || b.vendors - a.vendors)
    .slice(0, 10);

  // Network Effects & Bot Automation Moat
  const catalogMultiplier =
    totalProductsCount > 0
      ? Number(((totalProductsCount + resellerListingsCount) / totalProductsCount).toFixed(2))
      : 1;
  const fullAutoBots = vendors.filter((v) => v.copilotMode === "FULL_AUTO").length;
  const botAutomationPct =
    vendors.length > 0 ? Math.round((fullAutoBots / vendors.length) * 100) : 0;

  return NextResponse.json({
    range,
    generatedAt: new Date().toISOString(),
    executiveOverview: {
      annualizedGmvNaira,
      annualizedRevenueNaira,
      estimatedMrrUsd,
      estimatedMrrNaira,
      estimatedArrUsd,
      activeMerchantsCount,
      totalRegisteredStores: vendors.length,
      avgGmvPerActiveMerchantNaira,
      arpmNaira,
      totalBuyers,
      repeatBuyers,
      repeatBuyerRatePct,
      top5ConcentrationPct,
      top10ConcentrationPct,
      monthlyGrowth: Array.from(monthlyMap.values()),
      geographicFootprint,
      networkEffects: {
        activeMasterSkus: totalProductsCount,
        mirroredResellerListings: resellerListingsCount,
        catalogMultiplier,
        publishedMarketBoostStores: marketBoostCount.length,
        totalChatMessagesProcessed: storageCounts[0],
        botAutomationPct,
      },
      bankCompliance: {
        kycStoreCoveragePct,
        kycGmvCoveragePct,
        refundedNaira,
        refundRatePct,
        payoutSuccessPct,
        escrowLiabilityNaira: escrowAging.totalHeldNaira,
        staff2faCompliancePct,
        totalAuditedAdminActions: auditLogCount,
        blacklistedThreatsBlocked: blacklistCount,
        makerCheckerThresholdNaira: koboToNairaNumber(settings.makerCheckerThresholdKobo),
      },
    },
    systemHealth: {
      dbLatencyMs,
      webhookSuccessPct,
      webhooksTotal,
      webhooksFailed,
      gateways: {
        monnify: isMonnifyConfigured(),
        metaWhatsapp: Boolean(
          process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_SYSTEM_USER_TOKEN
        ),
        shipbubble: Boolean(process.env.SHIPBUBBLE_API_KEY),
        dojahKyc: Boolean(process.env.DOJAH_APP_ID && process.env.DOJAH_SECRET_KEY),
        resendMailer: Boolean(process.env.RESEND_API_KEY),
      },
      storage: {
        chatMessages: storageCounts[0],
        webhookLogs: storageCounts[1],
        commerceEvents: storageCounts[2],
        vendorSessions: storageCounts[3],
        mediaAssets: storageCounts[4],
      },
    },
    unitEconomics: {
      gmvNaira,
      gmvDeltaPct,
      splitRevenueNaira,
      subRevenueNaira,
      payoutFeesNaira,
      grossPlatformRevenueNaira,
      netPlatformRevenueNaira,
      effectiveTakeRatePct,
      directGmvNaira: koboToNairaNumber(directGmvKobo),
      dropshipGmvNaira: koboToNairaNumber(dropshipGmvKobo),
      configuredFxRate: settings.ngnUsdtRate,
      fxBufferPercent: settings.fxBufferPercent,
      avgSweptFx,
      outOfStockProducts,
      overallRtoPct:
        totalOrdersCreated > 0
          ? Number(((rtoOrdersCount / totalOrdersCreated) * 100).toFixed(1))
          : 0,
    },
    escrowAging,
    funnel,
    channels: Array.from(channelMap.values())
      .map((c) => ({
        ...c,
        aovNaira: c.paidOrders > 0 ? Math.round(c.gmvNaira / c.paidOrders) : 0,
        conversionPct: c.orders > 0 ? Math.round((c.paidOrders / c.orders) * 100) : 0,
      }))
      .sort((a, b) => b.gmvNaira - a.gmvNaira),
    courierScorecard,
    vendorScores,
    insights,
  });
}
