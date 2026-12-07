# CATERLOG SUPER ADMIN DASHBOARD — FINAL PRODUCT REQUIREMENTS DOCUMENT (PRD)

## 1. Plain-English Overview (What This Is & Why It Exists)

Think of **Caterlog** as a giant digital shopping mall:
* **Vendors** are shop owners with real products in stock[cite: 1, 3].
* **Dropshippers (Resellers)** are independent salespeople who mirror vendor products, add their own profit margin, and sell on WhatsApp, Instagram, Facebook, Telegram, and TikTok[cite: 1, 3, 5].
* **Buyers** are everyday customers paying through chat links or auto-generated websites[cite: 1, 9].

**The Super Admin Dashboard is the "Security & Control Room" of the entire mall.**
It lives in its **own separate GitHub repository** (deployed at `admin.caterlog.com`) and connects directly to the **exact same PostgreSQL database** used by the main Caterlog app[cite: 1, 7]. From this single control room, you and your team can monitor every naira and USDT moving across the platform, check if any vendor's WhatsApp/Instagram connection is broken, verify identities, manage delivery pickups, handle disputes manually, and **"step inside" any user's account** to fix issues when they get stuck[cite: 1, 2, 5].

---

## 2. Architecture & Database Safety Rules (Separate Repo, Shared Database)

Because this Super Admin Dashboard is in a **separate repository** from the main Caterlog app, the AI coding assistant and developers MUST follow these non-negotiable database rules:

1. **Shared `.env` Credentials:** Use the exact same `DATABASE_URL` (pooled) and `DIRECT_URL` (unpooled) from the main Caterlog Neon/Supabase PostgreSQL instance[cite: 1, 7].
2. **Pull Before Pushing Schema:** Run `npx prisma db pull` first to read all existing tables (`User`, `Product`, `Order`, `ResellerProductListing`, etc.)[cite: 1].
3. **NEVER Wipe or Reset:** **NEVER run `prisma migrate reset` or `prisma db push --force-reset`** in this repo—doing so will erase live user accounts and orders from the main app[cite: 1]. Only append new admin columns/tables and run `npx prisma db push`[cite: 1].
4. **Auto-Seed Founder Super Admin:** Include a safe seed script (`prisma/seed-admin.ts`) that checks for the founder's email (`FOUNDER_ADMIN_EMAIL` in `.env`) and creates/promotes that account to `role = 'SUPER_ADMIN'` without duplicating or deleting existing data[cite: 1].

---

## 3. Staff Roles & Mandatory 2FA Security

### 3.1 Mandatory Two-Factor Authentication (2FA)
* **Every internal staff member** (`SUPER_ADMIN`, `SUPPORT_AGENT`, `FINANCE_OFFICER`) MUST set up **TOTP Two-Factor Authentication** (Google Authenticator / Authy) on their first login.
* Without a verified 6-digit 2FA code, the backend blocks all access to `/api/admin/*` endpoints.

### 3.2 Internal Access Levels
| Staff Role | What They Can Do | What They Cannot Do |
| :--- | :--- | :--- |
| **`SUPER_ADMIN` (Founder / Owner)** | **Everything.** View all money, enter any user's account ("Login As User"), manually freeze/release/refund escrow disputes, change subscription rates, and manage staff roles. | Nothing is restricted. |
| **`SUPPORT_AGENT` (Customer Care)** | View user profiles, check WhatsApp/IG/FB health, use "Login As User" to help vendors fix products/settings, and track delivery riders. | Cannot touch escrow money, change platform pricing, or suspend users. |
| **`FINANCE_OFFICER` (Compliance & Accounts)** | View all payments, split payouts, USDT conversions, and approve/reject BVN/NIN verifications. | Cannot impersonate user accounts or alter system settings. |

---

## 4. Complete Feature Breakdown (Screen-by-Screen)

### Screen 1: 360° Command Center (Home Overview)
The main landing screen showing the real-time pulse of the entire Caterlog ecosystem, filterable by `Today`, `Last 7 Days`, `Last 30 Days`, and `All Time`[cite: 1]:

* **People on the Platform:**
  * **Total Registered Users** (Active vs. Suspended)[cite: 1]
  * **Total Vendors** (merchants selling their own stock)[cite: 1]
  * **Total Dropshippers** (resellers selling mirrored stock)[cite: 1]
  * **Total Hybrid Users** (users doing both)[cite: 1]
  * **Active Paid Subscribers** broken down by tier:
    * `$5 USDT/mo` — Reseller / Dropshipper[cite: 2]
    * `$10 USDT/mo` — Standard Vendor (Self-managed shipping)[cite: 2]
    * `$15 USDT/mo` — Growth Vendor (Market Boost + 3 Daily Pickup Windows / Station Delivery)[cite: 2]
    * `$20 USDT/mo` — Pro Concierge Vendor (All features + Express Doorstep Delivery & Caterlog Support)[cite: 2]
* **Catalog & Products:**
  * **Total Master Products** (uploaded by primary vendors)[cite: 1]
  * **Total Mirrored Dropship Listings** (copied by resellers)[cite: 1]
  * **Market Boost Wholesale Pool** (products open to the public reseller network)[cite: 1, 3]
* **Money & Treasury:**
  * **Total Transaction Volume (GMV):** Total money paid by buyers across all channels[cite: 1].
  * **Caterlog Platform Revenue:** Total split fees + monthly subscriptions earned[cite: 1].
  * **Funds Currently Held in Escrow:** Money awaiting courier delivery confirmation or manual dispute resolution[cite: 2, 4].
  * **USDT Treasury Summary:** Total NGN collected vs. total USDT converted[cite: 2].
* **Live Order Pipeline:**
  * `Total Created` | `Pending Payment` | `Paid & Packing` | `In Transit` | `Delivered / Completed` | `Cancelled / Returned (RTO)`[cite: 1, 3].

---

### Screen 2: User Directory & Login Sync Monitor
Every signup or login on the main Caterlog app syncs here in real time[cite: 1]. Searchable by **Name, Store Name, Email, Phone Number, or WhatsApp ID**[cite: 1].

* **Data Displayed per User:**
  * **Identity & Role:** Full Name, Business Name, Role (`VENDOR`, `DROPSHIPPER`, `HYBRID`), Status (`Active` or `Suspended`)[cite: 1].
  * **Login & Security Telemetry:** Email, Phone Number, Password Status (`Encrypted / Set` — *passwords are hashed with Argon2id/Bcrypt and never stored or displayed in plain text for legal/NDPR compliance*, paired with a 1-click **"Send Password Reset"** button), Last Login Date/Time, Last IP Address, and Total Login Count[cite: 1].
  * **Subscription Status:** Current plan ($5 / $10 / $15 / $20), NGN amount paid, and next renewal date[cite: 2].
  * **Trust & Payout Tier:**
    * `Level 0 (New)`: Payout unlocks upon courier `DELIVERED` scan[cite: 2].
    * `Level 1 (KYC Verified + 5 Clean Orders)`: Payout unlocks upon courier `PICKED_UP` scan[cite: 2].
    * `Level 2 (Trusted / Whitelisted)`: 0-second instant Monnify split payout at checkout[cite: 2].
* **Quick Action Buttons:**
  * **View 360° Profile** | **Login As User** | **Send Password Reset** | **Suspend / Reactivate**[cite: 1].

---

### Screen 3: Social Media & Bot Connection Health
Monitors the live API health of every user's connected sales channels so you can spot broken connections before vendors complain[cite: 1, 3]:

* **WhatsApp Business Cloud API Monitor:**
  * Displays WhatsApp Phone Number, **Phone Number ID**, and **WABA ID**[cite: 1, 4].
  * **Health Indicator:** `Green (Connected)` | `Yellow (Pending Setup)` | `Red (Token Expired / Disconnected)`[cite: 1].
  * **Last Activity Timestamp:** Exact time their bot last received or sent a message[cite: 1].
  * **1-Click "Test Ping" Button:** Sends a silent health-check ping to verify their WhatsApp token is active[cite: 1].
  * **Monthly Free Quota Tracker:** Shows how many of Meta's 1,000 free monthly service conversations each vendor has used.
* **Instagram, Facebook & Telegram Status:**
  * Connection status for Instagram Professional (Business/Creator) accounts, Facebook Pages, and Telegram VIP Channel Bots[cite: 3, 4].
  * **9:16 Auto-Flyer & Story Scheduler Status:** Shows whether daily Best-Seller (4-in-1 grid) and New Arrival flyers posted cleanly or threw an error[cite: 3].

---

### Screen 4: "Login As User" (Remote Support Impersonation)
Allows a Super Admin or Support Agent to enter any user's workspace without asking for their password[cite: 1]:

1. Admin clicks **"Login As User"** on the user's profile and enters a brief support reason (e.g., *"Fixing broken product price"*).
2. Backend verifies admin 2FA session, logs an uneditable record in `AdminAuditLog`, and issues a short-lived (30-minute) impersonation token[cite: 1].
3. Opens the user's exact Caterlog dashboard with a bright red top warning bar:
   > **⚠️ SUPER ADMIN SUPPORT MODE: Viewing [Vendor Store Name] ([Email]) — [Click Here to Exit]**[cite: 1]
4. Admin fixes catalog images, delivery settings, or social links, then clicks **Exit** to return to the Super Admin Dashboard[cite: 1].

---

### Screen 5: Global Orders, Split Payments & Manual Escrow Control
A master ledger of every transaction on Caterlog, giving Super Admins **100% manual control** over escrow and disputes:

* **Full Financial Breakdown per Order:**
  * Order ID, Timestamp, Sales Channel (`WhatsApp`, `Instagram`, `Telegram`, `TikTok Link`, `Website`)[cite: 1, 3].
  * **Buyer Phone**, **Primary Vendor** (base cost payout), **Dropshipper** (profit markup payout, if applicable), **Delivery Fee** (courier allocation), and **Caterlog Fee**[cite: 1, 3].
  * Payment Gateway Reference (Monnify) & Raw Webhook Inspector[cite: 1].
* **Manual Super Admin Controls (`SUPER_ADMIN` only):**
  * **Force Payment Re-Check:** Queries Monnify immediately if a buyer transferred funds and the webhook lagged[cite: 1, 5].
  * **Manual Escrow Freeze:** Locks funds immediately when a buyer or vendor reports an issue.
  * **Manual Escrow Release:** Releases held funds to the vendor/dropshipper once verified.
  * **Manual Full or Partial Refund:** Allows the Super Admin to manually refund either the **full order** OR a **partial amount** (e.g., refunding the product cost to the buyer while retaining the non-refundable courier delivery fee when a buyer rejects a package at the door)[cite: 2].

---

### Screen 6: Logistics & Scheduled Pickup Dispatch Board
Command board for **$15 Tier (Scheduled Pickup / Station)** and **$20 Tier (Pro Concierge Express)** orders[cite: 2]:

* **3 Daily Pickup Batch Queues (`10:00 AM`, `1:00 PM`, `4:00 PM`):** Groups paid orders by cutoff window (`4:01 PM–9:30 AM`, `9:31 AM–12:30 PM`, `12:31 PM–3:30 PM`) so operations can verify Shipbubble/Kwik/GIGL riders arrived on time[cite: 2].
* **Live Waybill & Rider Tracker:** Filter shipments by `Awaiting Pickup`, `Picked Up`, `In Transit`, `Delivered`, or `Returned to Origin (RTO)`[cite: 2].
* **Caterlog Care Hotline Lookup:** Because `$20 Pro Concierge` vendors have their phone numbers shielded from buyers, support agents use this search bar during buyer phone calls to check live rider status and waybill details immediately[cite: 2].

---

### Screen 7: Subscriptions & USDT Treasury Monitor
Tracks SaaS revenue and NGN-to-USDT treasury conversions[cite: 2]:

* **Subscription Ledger:** Lists every active, expiring, and overdue subscriber across the `$5`, `$10`, `$15`, and `$20` tiers, showing the local NGN amount paid and FX rate locked at checkout[cite: 2].
* **Fiat-to-USDT Conversion Log:** Tracks Naira subscription inflows swept via Yellow Card / Quidax / Daya into Caterlog's corporate USDT wallet (BEP20 / Polygon / TRC20)[cite: 2].

---

### Screen 8: Platform Settings & Immutable Audit Log
* **Dynamic Platform Controls (`SUPER_ADMIN` only):** Adjust NGN/USDT exchange rate buffers, platform split fee percentages, or toggle maintenance mode without touching code[cite: 2].
* **Permanent Security Audit Log:** A tamper-proof, read-only log recording every action taken by any staff member (logins, 2FA checks, impersonation sessions, manual escrow releases/refunds, account suspensions) with timestamps and IP addresses[cite: 1].

---

## 5. Database Schema Additions (`prisma/schema.prisma`)

*(Instructions for AI Coding Assistant: Run `npx prisma db pull` first, then merge these models/fields into the existing schema and run `npx prisma db push`—never reset the database)[cite: 1].*

```prisma
enum UserRole {
  VENDOR
  DROPSHIPPER
  HYBRID
  SUPER_ADMIN
  SUPPORT_AGENT
  FINANCE_OFFICER
}

enum WhatsAppConnectionStatus {
  DISCONNECTED
  PENDING_SETUP
  CONNECTED
  TOKEN_EXPIRED
}

enum EscrowStatus {
  NONE              // Level 2 Instant Split
  HELD              // Awaiting courier scan or manual review
  FROZEN_DISPUTE    // Manually frozen by Super Admin
  RELEASED          // Paid out to vendor/reseller
  REFUNDED_PARTIAL  // Product refunded, delivery fee retained
  REFUNDED_FULL     // Full refund issued
}

// Append these fields to the existing User model:
// role                UserRole                 @default(VENDOR)
// isActive            Boolean                  @default(true)
// lastLoginAt         DateTime?
// lastLoginIp         String?
// loginCount          Int                      @default(0)
// failedLoginAttempts Int                      @default(0)
// twoFactorSecret     String?                  // Encrypted TOTP secret for Admin roles
// twoFactorEnabled    Boolean                  @default(false)
// whatsappNumber      String?
// whatsappPhoneId     String?                  @unique
// wabaId              String?
// whatsappStatus      WhatsAppConnectionStatus @default(DISCONNECTED)
// lastWebhookAt       DateTime?
// trustLevel          Int                      @default(0) // 0 = New, 1 = Pickup Release, 2 = Instant Split

model AdminAuditLog {
  id           String   @id @default(uuid())
  adminId      String
  targetUserId String?
  orderId      String?
  action       String   // e.g., "IMPERSONATE_START", "ESCROW_MANUAL_RELEASE", "ESCROW_PARTIAL_REFUND", "USER_SUSPENDED"
  reason       String?
  metadata     Json?
  ipAddress    String?
  createdAt    DateTime @default(now())

  admin        User     @relation("AdminActor", fields: [adminId], references: [id])
  targetUser   User?    @relation("TargetUser", fields: [targetUserId], references: [id])
}