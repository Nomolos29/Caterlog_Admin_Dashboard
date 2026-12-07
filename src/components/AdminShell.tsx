"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Menu,
  X,
  Activity,
  Layers,
  LogOut,
  Wifi,
  Truck,
  Coins,
  Settings,
  FileCheck2,
  Landmark,
} from "lucide-react";

export interface AdminUserInfo {
  userId: string;
  email: string;
  fullName: string;
  role: string;
}

export interface ImpersonationInfo {
  targetUserId: string;
  email: string;
  fullName: string;
  role: string;
}

interface AlertCounts {
  pendingKyc: number;
  frozenDisputes: number;
  brokenWhatsapp: number;
  awaitingPickup: number;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  accent: string;
  alertKey?: keyof AlertCounts;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/admin",
    label: "360° Command Center",
    icon: LayoutDashboard,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-emerald-600",
  },
  {
    href: "/admin/users",
    label: "User Directory",
    icon: Users,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-sky-600",
  },
  {
    href: "/admin/kyc",
    label: "KYC Compliance",
    icon: FileCheck2,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-amber-600",
    alertKey: "pendingKyc",
  },
  {
    href: "/admin/channels",
    label: "Social & Bot Health",
    icon: Wifi,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-teal-600",
    alertKey: "brokenWhatsapp",
  },
  {
    href: "/admin/orders",
    label: "Orders & Escrow",
    icon: ShoppingBag,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-indigo-600",
    alertKey: "frozenDisputes",
  },
  {
    href: "/admin/payouts",
    label: "Payouts Ledger",
    icon: Landmark,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-emerald-600",
  },
  {
    href: "/admin/logistics",
    label: "Logistics & Pickups",
    icon: Truck,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-violet-600",
    alertKey: "awaitingPickup",
  },
  {
    href: "/admin/treasury",
    label: "Subscriptions & USDT",
    icon: Coins,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-amber-600",
  },
  {
    href: "/admin/catalog",
    label: "Catalog & Wholesale",
    icon: Layers,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-pink-600",
  },
  {
    href: "/admin/settings",
    label: "Settings & Audit Log",
    icon: Settings,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-slate-600",
  },
];

export function AdminShell({
  user,
  impersonation,
  children,
}: {
  user: AdminUserInfo;
  impersonation: ImpersonationInfo | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exitingImp, setExitingImp] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [alerts, setAlerts] = useState<AlertCounts>({
    pendingKyc: 0,
    frozenDisputes: 0,
    brokenWhatsapp: 0,
    awaitingPickup: 0,
  });

  useEffect(() => {
    fetch("/api/admin/alerts")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAlerts(d);
      })
      .catch(() => {});
  }, [pathname]);

  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const canImpersonate = user.role === "SUPER_ADMIN" || user.role === "SUPPORT_AGENT";

  async function handleExitImpersonation() {
    setExitingImp(true);
    await fetch("/api/admin/impersonate", { method: "DELETE" });
    router.push("/admin/users");
    router.refresh();
    setExitingImp(false);
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 text-slate-900">
      {impersonation && (
        <div className="sticky top-0 z-50 bg-red-600 text-white px-4 py-2.5 shadow-lg border-b border-red-700">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                ⚠️ SUPER ADMIN SUPPORT MODE: Viewing{" "}
                <span className="underline decoration-white/60">
                  {impersonation.fullName}
                </span>{" "}
                ({impersonation.email})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/admin/impersonated"
                className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 transition"
              >
                Open Workspace
              </Link>
              <button
                onClick={handleExitImpersonation}
                disabled={exitingImp}
                className="rounded-lg bg-white text-red-700 hover:bg-red-50 px-3 py-1 font-bold transition cursor-pointer"
              >
                {exitingImp ? "Exiting..." : "Click Here to Exit"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1">
        {/* Bright Lively Sidebar */}
        <aside
          className={`${
            mobileOpen ? "fixed inset-y-0 left-0 z-40 flex shadow-2xl" : "hidden"
          } lg:flex flex-col w-64 shrink-0 bg-white border-r border-slate-200/90`}
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
            <Link href="/admin" className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/25">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold tracking-tight text-slate-900">
                  Caterlog
                </div>
                <div className="text-[10px] uppercase tracking-widest text-emerald-600 font-bold">
                  Control Room
                </div>
              </div>
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden text-slate-400 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="px-4 pt-4 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Operations
          </div>

          <nav className="px-3 space-y-1 flex-1 overflow-y-auto pb-4">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/admin"
                  ? pathname === "/" || pathname === "/admin"
                  : pathname.startsWith(item.href) ||
                    (item.href === "/admin/settings" &&
                      pathname.startsWith("/admin/audit-logs"));
              const count = item.alertKey ? alerts[item.alertKey] : 0;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-gradient-to-r from-emerald-50 to-teal-50/70 text-emerald-900 ring-1 ring-emerald-200/80 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-emerald-600" : item.accent
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count > 0 && (
                    <span className="shrink-0 rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10px] font-bold tabular-nums">
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}

            {canImpersonate && (
              <Link
                href="/admin/impersonated"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition mt-2 ${
                  pathname.startsWith("/admin/impersonated")
                    ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                    : "text-slate-600 hover:text-red-700 hover:bg-red-50/60"
                }`}
              >
                <UserCheck className="h-4 w-4 shrink-0 text-red-500" />
                <span>Login As User</span>
              </Link>
            )}
          </nav>

          <div className="p-3.5 border-t border-slate-100 space-y-2.5 bg-slate-50/60">
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-[11px] text-emerald-800">
              <Activity className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span className="truncate font-semibold">2FA Active · Neon Live</span>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 p-3 shadow-2xs">
              <div className="text-xs font-bold text-slate-900 truncate">
                {user.fullName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  {user.role}
                </span>
                <button
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 px-2 py-1 text-[11px] font-semibold text-slate-600 transition cursor-pointer disabled:opacity-50"
                  title="Sign out"
                >
                  <LogOut className="h-3 w-3" />
                  {signingOut ? "..." : "Sign out"}
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Bright Canvas */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-16 border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                <span className="font-bold text-slate-800">
                  Caterlog Super Admin Control Plane
                </span>
                <span className="hidden sm:inline rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  {user.role}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="hidden md:inline rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
                {user.email}
              </span>
              <button
                onClick={handleSignOut}
                disabled={signingOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 px-3 py-1.5 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {signingOut ? "Signing out..." : "Sign Out"}
                </span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
