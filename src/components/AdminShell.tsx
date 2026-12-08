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
  Search,
  CheckSquare,
  MessageSquareWarning,
  Webhook,
  Megaphone,
  ArrowRight,
  ShieldBan,
  Database,
  BarChart3,
} from "lucide-react";
import { DialogProvider } from "@/components/DialogProvider";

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
  pendingApprovals: number;
  openDisputes: number;
  failedWebhooks: number;
}

interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

interface NavItem {
  href: string;
  label: string;
  section: "Overview" | "Users & Safety" | "Commerce & Finance" | "System & Ops";
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  accent: string;
  alertKey?: keyof AlertCounts;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/admin",
    label: "360° Command Center",
    section: "Overview",
    icon: LayoutDashboard,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-emerald-600",
  },
  {
    href: "/admin/analytics",
    label: "System Analysis",
    section: "Overview",
    icon: BarChart3,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER", "SUPPORT_AGENT"],
    accent: "text-indigo-600",
  },
  {
    href: "/admin/approvals",
    label: "Approvals Queue",
    section: "Overview",
    icon: CheckSquare,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-rose-600",
    alertKey: "pendingApprovals",
  },
  {
    href: "/admin/disputes",
    label: "Disputes & Tickets",
    section: "Overview",
    icon: MessageSquareWarning,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-orange-600",
    alertKey: "openDisputes",
  },
  {
    href: "/admin/users",
    label: "User Directory",
    section: "Users & Safety",
    icon: Users,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-sky-600",
  },
  {
    href: "/admin/kyc",
    label: "KYC Compliance",
    section: "Users & Safety",
    icon: FileCheck2,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-amber-600",
    alertKey: "pendingKyc",
  },
  {
    href: "/admin/safety",
    label: "Safety, Bans & WA Block",
    section: "Users & Safety",
    icon: ShieldBan,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-rose-600",
  },
  {
    href: "/admin/lifecycle",
    label: "Dormant & DB Cleanup",
    section: "Users & Safety",
    icon: Database,
    roles: ["SUPER_ADMIN"],
    accent: "text-slate-600",
  },
  {
    href: "/admin/orders",
    label: "Orders & Escrow",
    section: "Commerce & Finance",
    icon: ShoppingBag,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-indigo-600",
    alertKey: "frozenDisputes",
  },
  {
    href: "/admin/payouts",
    label: "Payouts Ledger",
    section: "Commerce & Finance",
    icon: Landmark,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-emerald-600",
  },
  {
    href: "/admin/treasury",
    label: "Subscriptions & USDT",
    section: "Commerce & Finance",
    icon: Coins,
    roles: ["SUPER_ADMIN", "FINANCE_OFFICER"],
    accent: "text-amber-600",
  },
  {
    href: "/admin/catalog",
    label: "Catalog & Wholesale",
    section: "Commerce & Finance",
    icon: Layers,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-pink-600",
  },
  {
    href: "/admin/channels",
    label: "Social & Bot Health",
    section: "System & Ops",
    icon: Wifi,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-teal-600",
    alertKey: "brokenWhatsapp",
  },
  {
    href: "/admin/logistics",
    label: "Logistics & Pickups",
    section: "System & Ops",
    icon: Truck,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
    accent: "text-violet-600",
    alertKey: "awaitingPickup",
  },
  {
    href: "/admin/webhooks",
    label: "Webhook DLQ & Replay",
    section: "System & Ops",
    icon: Webhook,
    roles: ["SUPER_ADMIN", "SUPPORT_AGENT", "FINANCE_OFFICER"],
    accent: "text-cyan-600",
    alertKey: "failedWebhooks",
  },
  {
    href: "/admin/broadcasts",
    label: "Platform Broadcasts",
    section: "System & Ops",
    icon: Megaphone,
    roles: ["SUPER_ADMIN"],
    accent: "text-fuchsia-600",
  },
  {
    href: "/admin/settings",
    label: "Settings & Audit Log",
    section: "System & Ops",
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const [alerts, setAlerts] = useState<AlertCounts>({
    pendingKyc: 0,
    frozenDisputes: 0,
    brokenWhatsapp: 0,
    awaitingPickup: 0,
    pendingApprovals: 0,
    openDisputes: 0,
    failedWebhooks: 0,
  });

  useEffect(() => {
    let active = true;
    const loadAlerts = () => {
      fetch("/api/admin/alerts")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && d) setAlerts(d);
        })
        .catch(() => {});
    };
    loadAlerts();
    const timer = setInterval(loadAlerts, 45_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pathname]);

  // Global Cmd+K / Ctrl+K shortcut + Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/admin/search?q=${encodeURIComponent(searchQuery.trim())}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results ?? []);
        }
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [searchQuery, searchOpen]);

  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const canImpersonate = user.role === "SUPER_ADMIN" || user.role === "SUPPORT_AGENT";

  const planeTitle =
    user.role === "SUPER_ADMIN"
      ? "Caterlog Super Admin Control Plane"
      : user.role === "FINANCE_OFFICER"
      ? "Caterlog Finance & Compliance Desk"
      : "Caterlog Support Operations Desk";

  async function handleExitImpersonation() {
    setExitingImp(true);
    try {
      await fetch("/api/admin/impersonate", { method: "DELETE" });
      router.push("/admin/users");
      router.refresh();
    } finally {
      setExitingImp(false);
    }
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
                ⚠️ {user.role.replace("_", " ")} SUPPORT MODE: Viewing{" "}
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

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="flex flex-1 items-start">
        <aside
          className={`${
            mobileOpen ? "fixed inset-y-0 left-0 z-40 flex shadow-2xl" : "hidden"
          } lg:flex lg:sticky ${
            impersonation ? "lg:top-11 lg:h-[calc(100vh-2.75rem)]" : "lg:top-0 lg:h-screen"
          } flex-col w-64 shrink-0 bg-white border-r border-slate-200/90`}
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

          <nav className="px-3 pt-3 space-y-4 flex-1 overflow-y-auto pb-4">
            {(["Overview", "Users & Safety", "Commerce & Finance", "System & Ops"] as const).map(
              (section) => {
                const items = visibleNavItems.filter((i) => i.section === section);
                if (items.length === 0) return null;
                return (
                  <div key={section} className="space-y-1">
                    <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      {section}
                    </div>
                    {items.map((item) => {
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
                          className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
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
                  </div>
                );
              }
            )}

            {canImpersonate && (
              <Link
                href="/admin/impersonated"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition mt-2 ${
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
              <span className="truncate font-semibold">2FA Verified · Live DB</span>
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
                >
                  <LogOut className="h-3 w-3" />
                  {signingOut ? "..." : "Sign out"}
                </button>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header
            className={`h-16 border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between sticky ${
              impersonation ? "top-11" : "top-0"
            } z-20`}
          >
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                <span className="font-bold text-slate-800">{planeTitle}</span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <button
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 transition cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <span className="hidden sm:inline">Search orders, users, waybills...</span>
                <kbd className="hidden md:inline rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                  Ctrl K
                </kbd>
              </button>
              <span className="hidden lg:inline rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
                {user.email}
              </span>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
            <DialogProvider>{children}</DialogProvider>
          </main>
        </div>
      </div>

      {/* Global Cmd+K Command Palette */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 backdrop-blur-xs pt-20 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order short codes, waybills, emails, phone numbers, payout refs..."
                className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              <button
                onClick={() => setSearchOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded bg-slate-100"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-2">
              {searching && (
                <div className="p-4 text-center text-xs text-slate-400">Searching...</div>
              )}
              {!searching && searchQuery.trim().length < 2 && (
                <div className="p-3 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Jump
                  </div>
                  {visibleNavItems.slice(0, 6).map((nav) => (
                    <button
                      key={nav.href}
                      onClick={() => {
                        setSearchOpen(false);
                        router.push(nav.href);
                      }}
                      className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition cursor-pointer"
                    >
                      <span>{nav.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 opacity-50" />
                    </button>
                  ))}
                </div>
              )}
              {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  No matching orders, users, vendors, or payouts found.
                </div>
              )}
              {searchResults.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery("");
                    router.push(r.href);
                  }}
                  className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-slate-50 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {r.type}
                      </span>
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {r.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {r.subtitle}
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
