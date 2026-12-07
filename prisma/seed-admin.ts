import { PrismaClient, UserRole, WhatsAppConnectionStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function upsertStaffAccount(params: {
  email: string;
  phone: string;
  password: string;
  fullName: string;
  businessName: string;
  role: UserRole;
}) {
  const existing = await prisma.user.findUnique({ where: { email: params.email } });
  let user;

  if (existing) {
    const passwordHash = await bcrypt.hash(params.password, 12);
    user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        role: params.role,
        passwordHash,
        isActive: true,
        isVerified: true,
      },
    });
    console.log(`[seed-admin] Promoted existing account ${params.email} -> ${params.role}`);
  } else {
    const passwordHash = await bcrypt.hash(params.password, 12);
    user = await prisma.user.create({
      data: {
        email: params.email,
        phone: params.phone,
        passwordHash,
        fullName: params.fullName,
        businessName: params.businessName,
        role: params.role,
        isActive: true,
        isVerified: true,
        kycStatus: "VERIFIED",
        whatsappStatus: WhatsAppConnectionStatus.CONNECTED,
        trustLevel: 2,
      },
    });
    console.log(`[seed-admin] Created ${params.role} account: ${params.email}`);
  }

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
    },
  });

  return user;
}

async function main() {
  const founderEmail = (
    process.env.FOUNDER_ADMIN_EMAIL || "nomolos2019@gmail.com"
  )
    .trim()
    .toLowerCase();
  const founderPassword = process.env.FOUNDER_ADMIN_PASSWORD || "Shemilore#2019";
  const founderName = process.env.FOUNDER_ADMIN_NAME || "Caterlog Founder (Super Admin)";
  const founderPhone = process.env.FOUNDER_ADMIN_PHONE || "+2348000000009";

  await upsertStaffAccount({
    email: founderEmail,
    phone: founderPhone,
    password: founderPassword,
    fullName: founderName,
    businessName: "Caterlog HQ",
    role: UserRole.SUPER_ADMIN,
  });

  await upsertStaffAccount({
    email: "support@caterlog.africa",
    phone: "+2348000000002",
    password: process.env.SUPPORT_AGENT_PASSWORD || "CaterlogSupport#2026",
    fullName: "Chidinma Okafor (Support Ops)",
    businessName: "Caterlog Support",
    role: UserRole.SUPPORT_AGENT,
  });

  await upsertStaffAccount({
    email: "finance@caterlog.africa",
    phone: "+2348000000003",
    password: process.env.FINANCE_OFFICER_PASSWORD || "CaterlogFinance#2026",
    fullName: "Tobi Adeyemi (Finance Officer)",
    businessName: "Caterlog Treasury",
    role: UserRole.FINANCE_OFFICER,
  });

  await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      ngnUsdtRate: 1620,
      fxBufferPercent: 2.5,
      platformFeeBps: 150,
      resellerTierUsd: 5,
      standardTierUsd: 10,
      growthTierUsd: 15,
      proConciergeTierUsd: 20,
      maintenanceMode: false,
    },
  });

  console.log("[seed-admin] PlatformSetting defaults verified. Mandatory TOTP 2FA will prompt on first login.");
}

main()
  .catch((err) => {
    console.error("[seed-admin] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
