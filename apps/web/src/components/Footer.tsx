import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import React from "react";

export function Footer() {
  return (
    <footer className="border-t border-[#E4E2DC] bg-[#0C1118] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="flex h-8 w-8 items-center justify-center bg-[#C84B13] text-white rounded-sm">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span className="text-base font-extrabold tracking-tight text-white">INSURECORE</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Precision policy administration, transparent underwriting schedules, and audit-grade
              claims adjudication across India.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-widest text-white mb-3">
              Coverage Lines
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li><Link href="/products" className="hover:text-white">Motor Prime Comprehensive</Link></li>
              <li><Link href="/products" className="hover:text-white">GrihaRaksha Home Protection</Link></li>
              <li><Link href="/products" className="hover:text-white">AarogyaCare Health &amp; Hospital</Link></li>
              <li><Link href="/products" className="hover:text-white">VyaparShield Commercial Liability</Link></li>
              <li><Link href="/products" className="hover:text-white">JeevanHorizon Term Life</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-widest text-white mb-3">
              Platform Portals
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li><Link href="/quotes/new" className="hover:text-white">Instant Quote Calculator</Link></li>
              <li><Link href="/dashboard" className="hover:text-white">Policyholder &amp; Staff Desk</Link></li>
              <li><Link href="/claims/new" className="hover:text-white">File a Claim (FNOL)</Link></li>
              <li><Link href="/about" className="hover:text-white">Underwriting Standards</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-widest text-white mb-3">
              Governance &amp; Access
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li><Link href="/login" className="hover:text-white">Member &amp; Staff Sign In</Link></li>
              <li><Link href="/register" className="hover:text-white">Open Policyholder Account</Link></li>
              <li><span className="text-slate-500">Rating Schedule: FY 2026-27</span></li>
              <li><span className="text-slate-500">Mumbai • Bengaluru • Delhi NCR</span></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} InsureCore India Assurance Services. All rights reserved.</p>
          <p>Transparent coverage • Verified claims • Single-payout guarantee.</p>
        </div>
      </div>
    </footer>
  );
}
