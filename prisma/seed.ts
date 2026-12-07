import { PrismaClient, UserRole, WhatsAppConnectionStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function syncDirectoryEntry(user: {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  businessName: string | null;
  role: UserRole;
  isActive: boolean;
  isVerified: boolean;
  whatsappStatus: WhatsAppConnectionStatus;
  kycStatus: string;
  lastLoginAt: Date | null;
  loginCount: number;
}) {
  await prisma.users.upsert({
    where: { userId: user.id },
    update: {
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      businessName: user.businessName,
      role: user.role,
      isActive: user.isActive,
      isVerified: user.isVerified,
      whatsappStatus: user.whatsappStatus,
      kycStatus: user.kycStatus,
      lastLoginAt: user.lastLoginAt,
      loginCount: user.loginCount,
    },
    create: {
      userId: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      businessName: user.businessName,
      role: user.role,
      isActive: user.isActive,
      isVerified: user.isVerified,
      whatsappStatus: user.whatsappStatus,
      kycStatus: user.kycStatus,
      lastLoginAt: user.lastLoginAt,
      loginCount: user.loginCount,
    },
  });
}

async function main() {
  const adminPasswordHash = await bcrypt.hash("CaterlogAdmin#2026", 12);
  const supportPasswordHash = await bcrypt.hash("CaterlogSupport#2026", 12);
  const vendorDefaultHash = await bcrypt.hash("VendorTemp#2026", 12);

  const superAdmin = await prisma.user.upsert({
    where: { email: "admin@caterlog.africa" },
    update: {},
    create: {
      email: "admin@caterlog.africa",
      phone: "+2348000000001",
      passwordHash: adminPasswordHash,
      fullName: "Caterlog Super Admin",
      businessName: "Caterlog HQ",
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isVerified: true,
      kycStatus: "VERIFIED",
      whatsappStatus: WhatsAppConnectionStatus.CONNECTED,
      loginCount: 14,
      lastLoginAt: new Date(),
      lastLoginIp: "102.89.34.12",
    },
  });
  await syncDirectoryEntry(superAdmin);

  const supportAgent = await prisma.user.upsert({
    where: { email: "support@caterlog.africa" },
    update: {},
    create: {
      email: "support@caterlog.africa",
      phone: "+2348000000002",
      passwordHash: supportPasswordHash,
      fullName: "Chidinma Okafor (Support Ops)",
      businessName: "Caterlog Support",
      role: UserRole.SUPPORT_AGENT,
      isActive: true,
      isVerified: true,
      kycStatus: "VERIFIED",
      whatsappStatus: WhatsAppConnectionStatus.CONNECTED,
      loginCount: 6,
      lastLoginAt: new Date(Date.now() - 3600 * 1000 * 5),
      lastLoginIp: "102.89.41.88",
    },
  });
  await syncDirectoryEntry(supportAgent);

  // Sync existing Vendor records + latest KYC submission into User (full profile) & Users (directory)
  const vendors = await prisma.vendor.findMany({
    include: {
      VendorKycSubmission: { orderBy: { submittedAt: "desc" }, take: 1 },
      Product: true,
      Order: { include: { PaymentInvoice: { include: { PaymentTransaction: true } } } },
    },
  });

  let primaryVendorUserId: string | null = null;

  for (const v of vendors) {
    if (!v.whatsappPhone) continue;
    const vendorPhone = v.whatsappPhone;
    const fallbackEmail = `${v.slug}@vendors.caterlog.africa`;
    const roleMap: Record<string, UserRole> = {
      vendor: UserRole.VENDOR,
      supplier: UserRole.VENDOR,
      reseller: UserRole.DROPSHIPPER,
      dropshipper: UserRole.DROPSHIPPER,
      hybrid: UserRole.HYBRID,
    };
    const mappedRole = roleMap[v.role.toLowerCase()] ?? UserRole.VENDOR;
    const latestKyc = v.VendorKycSubmission[0];

    const vendorUser = await prisma.user.upsert({
      where: { phone: vendorPhone },
      update: {
        businessName: v.businessName,
        whatsappNumber: v.whatsappPhone,
        whatsappPhoneId: v.whatsappPhoneId,
        wabaId: v.wabaId,
        monnifyAccountRef: v.monnifySubAccountCode,
        monnifySubAccountCode: v.monnifySubAccountCode,
        kycStatus: latestKyc?.status ?? v.verificationStatus,
        cacNumber: latestKyc?.cacNumber ?? v.cacNumber,
        tinNumber: latestKyc?.tinNumber ?? v.tinNumber,
        businessAddress: latestKyc?.businessAddress ?? "14 Allen Avenue, Ikeja, Lagos",
        businessCategory: latestKyc?.businessCategory ?? "Fashion & Footwear",
        bankCode: latestKyc?.bankCode ?? v.settlementBankCode ?? "058",
        bankName: latestKyc?.bankName ?? v.settlementBankName ?? "GTBank",
        accountNumber: latestKyc?.accountNumber ?? v.settlementAccountNum ?? "0123456789",
        resolvedAccountName:
          latestKyc?.resolvedAccountName ?? v.settlementAccountName ?? v.businessName,
        cacDocumentUploaded: latestKyc?.cacDocumentUploaded ?? true,
        idDocumentUploaded: latestKyc?.idDocumentUploaded ?? true,
        kycReviewerNotes: latestKyc?.reviewerNotes ?? null,
        kycSubmittedAt: latestKyc?.submittedAt ?? new Date(),
        kycReviewedAt: latestKyc?.reviewedAt ?? v.verifiedAt,
        baseCity: v.baseCity,
        baseState: v.baseState,
        instagramHandle: v.instagramHandle,
        storefrontSlug: v.slug,
        lastWebhookAt: new Date(Date.now() - 1000 * 60 * 18),
        whatsappStatus: v.whatsappPhoneId
          ? WhatsAppConnectionStatus.CONNECTED
          : WhatsAppConnectionStatus.PENDING_SETUP,
      },
      create: {
        email: fallbackEmail,
        phone: vendorPhone,
        passwordHash: vendorDefaultHash,
        fullName: v.businessName,
        businessName: v.businessName,
        role: mappedRole,
        isActive: true,
        isVerified: v.verificationStatus === "VERIFIED",
        loginCount: 28,
        lastLoginAt: new Date(Date.now() - 1000 * 60 * 42),
        lastLoginIp: "197.210.54.101",
        whatsappNumber: v.whatsappPhone,
        whatsappPhoneId: v.whatsappPhoneId,
        wabaId: v.wabaId,
        lastWebhookAt: new Date(Date.now() - 1000 * 60 * 18),
        whatsappStatus: v.whatsappPhoneId
          ? WhatsAppConnectionStatus.CONNECTED
          : WhatsAppConnectionStatus.PENDING_SETUP,
        monnifyAccountRef: v.monnifySubAccountCode,
        monnifySubAccountCode: v.monnifySubAccountCode,
        kycStatus: latestKyc?.status ?? v.verificationStatus,
        cacNumber: latestKyc?.cacNumber ?? v.cacNumber,
        tinNumber: latestKyc?.tinNumber ?? v.tinNumber,
        businessAddress: latestKyc?.businessAddress ?? "14 Allen Avenue, Ikeja, Lagos",
        businessCategory: latestKyc?.businessCategory ?? "Fashion & Footwear",
        bankCode: latestKyc?.bankCode ?? v.settlementBankCode ?? "058",
        bankName: latestKyc?.bankName ?? v.settlementBankName ?? "GTBank",
        accountNumber: latestKyc?.accountNumber ?? v.settlementAccountNum ?? "0123456789",
        resolvedAccountName:
          latestKyc?.resolvedAccountName ?? v.settlementAccountName ?? v.businessName,
        cacDocumentUploaded: latestKyc?.cacDocumentUploaded ?? true,
        idDocumentUploaded: latestKyc?.idDocumentUploaded ?? true,
        kycReviewerNotes: latestKyc?.reviewerNotes ?? null,
        kycSubmittedAt: latestKyc?.submittedAt ?? new Date(),
        kycReviewedAt: latestKyc?.reviewedAt ?? v.verifiedAt,
        baseCity: v.baseCity,
        baseState: v.baseState,
        instagramHandle: v.instagramHandle,
        storefrontSlug: v.slug,
      },
    });
    primaryVendorUserId = vendorUser.id;
    await syncDirectoryEntry(vendorUser);
  }

  // Additional realistic Vendor, Dropshipper & Hybrid users
  const sampleAccounts = [
    {
      email: "tunde.laces@vendors.caterlog.africa",
      phone: "+2348034459901",
      fullName: "Tunde Bakare",
      businessName: "Balogun Lace & Fabrics Wholesale",
      role: UserRole.VENDOR,
      isActive: true,
      isVerified: true,
      kycStatus: "VERIFIED",
      whatsappStatus: WhatsAppConnectionStatus.CONNECTED,
      whatsappNumber: "+2348034459901",
      whatsappPhoneId: "1410791188799001",
      wabaId: "1168011679234278",
      cacNumber: "RC-1904882",
      tinNumber: "20499182-0001",
      businessAddress: "Block C, Balogun Market, Lagos Island",
      businessCategory: "Textiles & Wholesale",
      bankCode: "044",
      bankName: "Access Bank",
      accountNumber: "0782341190",
      resolvedAccountName: "BALOGUN LACE AND FABRICS LTD",
      monnifySubAccountCode: "MFY_SUB_88219041",
      baseCity: "Lagos Island",
      baseState: "Lagos",
      loginCount: 41,
      lastLoginIp: "105.112.90.44",
    },
    {
      email: "zainab.glow@resellers.caterlog.africa",
      phone: "+2348092217734",
      fullName: "Zainab Danjuma",
      businessName: "Zee Closet Dropshipping",
      role: UserRole.DROPSHIPPER,
      isActive: true,
      isVerified: true,
      kycStatus: "TIER_1",
      whatsappStatus: WhatsAppConnectionStatus.CONNECTED,
      whatsappNumber: "+2348092217734",
      whatsappPhoneId: "1410791188799002",
      wabaId: "1168011679234278",
      cacNumber: "BN-3381920",
      tinNumber: null,
      businessAddress: "Wuse 2, Abuja FCT",
      businessCategory: "Fashion & Footwear",
      bankCode: "50211",
      bankName: "Kuda Microfinance Bank",
      accountNumber: "2019488321",
      resolvedAccountName: "ZAINAB DANJUMA",
      monnifySubAccountCode: "MFY_SUB_77319022",
      baseCity: "Abuja",
      baseState: "FCT",
      loginCount: 19,
      lastLoginIp: "197.211.61.18",
    },
    {
      email: "kemi.styles@hybrid.caterlog.africa",
      phone: "+2348126604109",
      fullName: "Kemi Adebayo",
      businessName: "Lekki Luxe Hub",
      role: UserRole.HYBRID,
      isActive: true,
      isVerified: false,
      kycStatus: "PENDING_REVIEW",
      whatsappStatus: WhatsAppConnectionStatus.TOKEN_EXPIRED,
      whatsappNumber: "+2348126604109",
      whatsappPhoneId: "1410791188799003",
      wabaId: "1168011679234278",
      cacNumber: "RC-2190445",
      tinNumber: "31094811-0001",
      businessAddress: "Admiralty Way, Lekki Phase 1, Lagos",
      businessCategory: "Luxury Footwear & Bags",
      bankCode: "057",
      bankName: "Zenith Bank",
      accountNumber: "1019948271",
      resolvedAccountName: "LEKKI LUXE HUB ENTERPRISE",
      monnifySubAccountCode: "MFY_SUB_55120984",
      baseCity: "Lekki",
      baseState: "Lagos",
      loginCount: 9,
      lastLoginIp: "102.89.22.190",
    },
  ];

  let dropshipperUserId: string | null = null;

  for (const acc of sampleAccounts) {
    const u = await prisma.user.upsert({
      where: { email: acc.email },
      update: {},
      create: {
        email: acc.email,
        phone: acc.phone,
        passwordHash: vendorDefaultHash,
        fullName: acc.fullName,
        businessName: acc.businessName,
        role: acc.role,
        isActive: acc.isActive,
        isVerified: acc.isVerified,
        kycStatus: acc.kycStatus,
        whatsappStatus: acc.whatsappStatus,
        whatsappNumber: acc.whatsappNumber,
        whatsappPhoneId: acc.whatsappPhoneId,
        wabaId: acc.wabaId,
        lastWebhookAt: new Date(Date.now() - 1000 * 60 * 95),
        cacNumber: acc.cacNumber,
        tinNumber: acc.tinNumber,
        businessAddress: acc.businessAddress,
        businessCategory: acc.businessCategory,
        bankCode: acc.bankCode,
        bankName: acc.bankName,
        accountNumber: acc.accountNumber,
        resolvedAccountName: acc.resolvedAccountName,
        cacDocumentUploaded: true,
        idDocumentUploaded: true,
        kycSubmittedAt: new Date(Date.now() - 86400 * 1000 * 2),
        monnifyAccountRef: acc.monnifySubAccountCode,
        monnifySubAccountCode: acc.monnifySubAccountCode,
        baseCity: acc.baseCity,
        baseState: acc.baseState,
        loginCount: acc.loginCount,
        lastLoginAt: new Date(Date.now() - 3600 * 1000 * 3),
        lastLoginIp: acc.lastLoginIp,
      },
    });
    if (acc.role === UserRole.DROPSHIPPER) {
      dropshipperUserId = u.id;
    }
    await syncDirectoryEntry(u);
  }

  // Seed ResellerProductListing records from existing Vendor Products
  const firstVendor = vendors[0];
  if (firstVendor && firstVendor.Product.length > 0) {
    for (const prod of firstVendor.Product.slice(0, 4)) {
      const markup = (prod.basePriceKobo * 2000n) / 10000n;
      await prisma.resellerProductListing.upsert({
        where: {
          vendorId_productId_skuCode: {
            vendorId: firstVendor.id,
            productId: prod.id,
            skuCode: prod.skuCode,
          },
        },
        update: {
          resellerUserId: dropshipperUserId ?? primaryVendorUserId,
          vendorCostKobo: prod.basePriceKobo,
          resellerPriceKobo: prod.basePriceKobo + markup,
          markupKobo: markup,
          isActive: true,
        },
        create: {
          resellerUserId: dropshipperUserId ?? primaryVendorUserId,
          vendorId: firstVendor.id,
          productId: prod.id,
          skuCode: prod.skuCode,
          productName: prod.name,
          vendorCostKobo: prod.basePriceKobo,
          resellerPriceKobo: prod.basePriceKobo + markup,
          markupKobo: markup,
          isActive: true,
        },
      });
    }

    // Seed WebhookEventLog records from existing Orders
    const existingWebhookLogs = await prisma.webhookEventLog.count();
    if (existingWebhookLogs === 0 && firstVendor.Order.length > 0) {
      for (const ord of firstVendor.Order) {
        const isPending = ord.status === "PENDING_PAYMENT";
        await prisma.webhookEventLog.create({
          data: {
            provider: "MONNIFY",
            eventType: isPending ? "SUCCESSFUL_TRANSACTION_TIMEOUT" : "SUCCESSFUL_TRANSACTION",
            reference: ord.paymentTransactionRef ?? `MNFY_${ord.shortCode}`,
            orderId: ord.id,
            vendorId: firstVendor.id,
            signatureValid: true,
            status: isPending ? "TIMED_OUT" : "PROCESSED",
            errorMessage: isPending
              ? "Upstream Monnify verification call timed out after 15000ms"
              : null,
            payload: {
              eventType: "SUCCESSFUL_TRANSACTION",
              eventData: {
                product: { reference: ord.shortCode, type: "RESERVED_ACCOUNT" },
                amountPaid: Number(ord.totalAmountKobo) / 100,
                settlementAmount: Number(ord.totalAmountKobo) / 100,
                paymentStatus: "PAID",
                paymentReference: ord.paymentTransactionRef ?? `MNFY_${ord.shortCode}`,
              },
            },
            processedAt: isPending ? null : new Date(),
          },
        });
      }
    }
  }

  console.log("Seeded Super Admin, Users directory, ResellerProductListing & WebhookEventLog.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
