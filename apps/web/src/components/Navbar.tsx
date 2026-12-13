"use client";

import { Menu, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useState } from "react";
import { useAuth } from "../lib/auth-context";

const PUBLIC_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/products", label: "Products & Coverage" },
  { href: "/quotes/new", label: "Instant Quote" },
  { href: "/about", label: "Underwriting & Trust" },
];

export function Navbar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#E4E2DC] bg-[#F7F6F2]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center bg-[#0C1118] text-white rounded-sm group-hover:bg-[#C84B13] transition-colors">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <span className="block text-base font-extrabold tracking-tight text-[#0F1419]">
              INSURECORE
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#64748B]">
              Policy & Claims Ledger
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {PUBLIC_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-sm font-medium transition-colors ${
                  active
                    ? "text-[#C84B13] font-semibold"
                    : "text-[#475569] hover:text-[#0F1419]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 bg-[#0C1118] px-4 py-2 text-sm font-semibold text-white rounded-sm hover:bg-[#C84B13] transition-colors"
            >
              Open Workspace
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="px-3.5 py-2 text-sm font-semibold text-[#0F1419] hover:text-[#C84B13] transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center bg-[#C84B13] px-4 py-2 text-sm font-semibold text-white rounded-sm hover:bg-[#A83C0D] transition-colors"
              >
                Get Covered
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="md:hidden inline-flex items-center justify-center p-2 text-[#0F1419] border border-[#E4E2DC] rounded-sm bg-white"
          aria-label="Toggle navigation menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-[#E4E2DC] bg-white px-4 py-4 space-y-3">
          {PUBLIC_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="block py-1.5 text-sm font-medium text-[#0F1419] hover:text-[#C84B13]"
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-3 border-t border-[#E4E2DC] flex flex-col gap-2">
            {user ? (
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="w-full text-center bg-[#0C1118] px-4 py-2.5 text-sm font-semibold text-white rounded-sm"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="w-full text-center border border-[#E4E2DC] px-4 py-2.5 text-sm font-semibold text-[#0F1419] rounded-sm"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="w-full text-center bg-[#C84B13] px-4 py-2.5 text-sm font-semibold text-white rounded-sm"
                >
                  Create Policyholder Account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
