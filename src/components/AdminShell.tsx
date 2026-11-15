"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  FileText,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Menu,
  X,
  Activity,
  Layers,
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

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/orders", label: "Orders & Splits", icon: ShoppingBag },
  { href: "/admin/catalog", label: "Catalog & Dropship", icon: Layers },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: FileText },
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

  async function handleExitImpersonation() {
    setExitingImp(true);
    await fetch("/api/admin/impersonate", { method: "DELETE" });
    router.push("/admin/users");
    router.refresh();
    setExitingImp(false);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6FA] text-slate-900">
      {impersonation && (
        <div className="sticky top-0 z-50 bg-amber-400 text-slate-950 px-4 py-2.5 shadow-md border-b border-amber-500/40">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                ⚠️ SUPER ADMIN IMPERSONATION MODE: Viewing as{" "}
                <span className="underline decoration-slate-950/50">
                  {impersonation.fullName}
                </span>{" "}
                ({impersonation.email})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/admin/impersonated"
                className="rounded-lg bg-slate-950/10 hover:bg-slate-950/20 px-3 py-1 transition"
              >
                Open Workspace
              </Link>
              <button
                onClick={handleExitImpersonation}
                disabled={exitingImp}
                className="rounded-lg bg-slate-950 text-amber-300 hover:bg-slate-900 px-3 py-1 transition cursor-pointer"
              >
                {exitingImp ? "Exiting..." : "Exit Impersonation"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1">
        {/* Midnight Sidebar */}
        <aside
          className={`${
            mobileOpen ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
          } lg:flex flex-col w-64 shrink-0 bg-[#0B1120] text-slate-200 border-r border-slate-800/80`}
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
            <Link href="/admin" className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-slate-950 shadow-lg shadow-emerald-500/20">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-white">
                  Caterlog
                </div>
                <div className="text-[10px] uppercase tracking-widest text-emerald-400 font-semibold">
                  Super Admin
                </div>
              </div>
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="px-4 pt-5 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Control Plane
          </div>

          <nav className="px-3 space-y-1 flex-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/admin"
                  ? pathname === "/" || pathname === "/admin"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-white/10 text-white shadow-sm ring-1 ring-white/10"
                      : "text-slate-400 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <Link
              href="/admin/impersonated"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition mt-2 ${
                pathname.startsWith("/admin/impersonated")
                  ? "bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30"
                  : "text-slate-400 hover:text-amber-300 hover:bg-white/5"
              }`}
            >
              <UserCheck className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Impersonation Tool</span>
            </Link>
          </nav>

          <div className="p-4 border-t border-white/10 space-y-3">
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-[11px] text-emerald-300">
              <Activity className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span className="truncate font-medium">Neon PostgreSQL Live</span>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <div className="text-xs font-semibold text-white truncate">
                {user.fullName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
              <span className="mt-2 inline-flex items-center rounded-md bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                {user.role}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Light Canvas */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-16 border-b border-slate-200/80 bg-white/80 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="font-medium text-slate-700">
                  Caterlog Super Admin Control Plane
                </span>
                <span className="hidden sm:inline text-slate-400">
                  • Direct Access Mode
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="hidden md:inline rounded-full bg-slate-100 border border-slate-200 px-3 py-1 font-medium text-slate-700">
                {user.email}
              </span>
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
