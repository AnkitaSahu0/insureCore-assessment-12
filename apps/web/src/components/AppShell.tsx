"use client";

import {
  Activity,
  Award,
  BarChart3,
  Briefcase,
  ClipboardCheck,
  FileCheck2,
  FileText,
  FolderLock,
  Gavel,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useAuth } from "../lib/auth-context";
import type { UserRole } from "../lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Command",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/products", label: "Products & Rules", icon: Briefcase },
    ],
  },
  {
    heading: "Policy & Underwriting",
    items: [
      { href: "/quotes", label: "Quotes Pipeline", icon: FileText },
      { href: "/quotes/new", label: "New Quote", icon: SlidersHorizontal },
      { href: "/policies", label: "Policies", icon: FileCheck2 },
      { href: "/endorsements", label: "Endorsements", icon: Award },
      { href: "/renewals", label: "Renewals", icon: RefreshCw },
    ],
  },
  {
    heading: "Claims & Settlement",
    items: [
      { href: "/claims", label: "Claims Ledger", icon: ClipboardCheck },
      { href: "/claims/new", label: "Submit Claim (FNOL)", icon: ShieldAlert },
      {
        href: "/assessments",
        label: "Assessments",
        icon: Activity,
        roles: ["CLAIMS_OFFICER", "UNDERWRITER", "ADMINISTRATOR"],
      },
      { href: "/appeals", label: "Appeals", icon: Gavel },
      {
        href: "/settlements",
        label: "Settlements",
        icon: Wallet,
        roles: ["FINANCE_OFFICER", "ADMINISTRATOR", "CLAIMS_OFFICER", "POLICYHOLDER"],
      },
      { href: "/documents", label: "Evidence Vault", icon: FolderLock },
    ],
  },
  {
    heading: "Governance",
    items: [
      {
        href: "/analytics",
        label: "Claims Analytics",
        icon: BarChart3,
        roles: ["INSURANCE_AGENT", "UNDERWRITER", "CLAIMS_OFFICER", "FINANCE_OFFICER", "ADMINISTRATOR"],
      },
      {
        href: "/audit",
        label: "Audit Trail",
        icon: ShieldCheck,
        roles: ["UNDERWRITER", "CLAIMS_OFFICER", "FINANCE_OFFICER", "ADMINISTRATOR"],
      },
      {
        href: "/admin",
        label: "Admin & Incidents",
        icon: SlidersHorizontal,
        roles: ["ADMINISTRATOR"],
      },
      { href: "/settings", label: "Security & Profile", icon: Settings },
    ],
  },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 border-2 border-[#0C1118] border-t-[#C84B13] rounded-full animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#64748B]">
            Verifying Session
          </p>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0C1118] text-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/10">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center bg-[#C84B13] text-white rounded-sm">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="text-sm font-extrabold tracking-tight text-white">INSURECORE</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (i) => !i.roles || i.roles.includes(user.role)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading}>
              <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== "/dashboard" &&
                      item.href !== "/quotes" &&
                      item.href !== "/claims" &&
                      pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-sm transition-colors ${
                        active
                          ? "bg-[#C84B13] text-white font-semibold"
                          : "text-slate-300 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-white/10 p-4 bg-[#090D12]">
        <div className="mb-3">
          <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
          <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
          <span className="mt-1.5 inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-white/10 text-amber-300 rounded-sm">
            {user.role.replace(/_/g, " ")}
          </span>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            router.push("/login");
          }}
          className="flex w-full items-center justify-center gap-2 border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 rounded-sm hover:bg-white/10 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F6F2]">
      {/* Desktop Rail */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#E4E2DC] bg-white/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 border border-[#E4E2DC] rounded-sm text-[#0F1419]"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F1419] truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-[#64748B] truncate">{subtitle}</p>
                )}
              </div>
            </div>
            {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
