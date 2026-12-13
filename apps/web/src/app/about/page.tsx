import { CheckCircle2, Database, FileCheck, Lock, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";
import React from "react";
import { Footer } from "../../components/Footer";
import { Navbar } from "../../components/Navbar";

const CONTROLS = [
  {
    icon: Scale,
    title: "Exact Tariff Rating Rules",
    body: "All premium, deductible discount, GST, and pro-rata endorsement calculations run under versioned tariff schedules (2026.1.0, 2026.2.0) with zero rounding drift.",
  },
  {
    icon: FileCheck,
    title: "Policy Window & Exclusion Screening",
    body: "Before any claim enters review, the platform verifies active policy status, incident date within the coverage period, waiting periods, and explicit policy exclusions.",
  },
  {
    icon: Lock,
    title: "Single-Approval & Single-Payout Locks",
    body: "Concurrent review locks prevent duplicate approvals, and settlement disbursement records enforce strict one-payout-per-claim guarantees.",
  },
  {
    icon: Database,
    title: "Immutable Compliance Ledger",
    body: "Every quote, policy issuance, endorsement, assessment, appeal, settlement, and role update is recorded in an append-only tamper-evident audit trail.",
  },
  {
    icon: ShieldCheck,
    title: "Verified Evidence Vault",
    body: "Uploaded documents undergo format validation, checksum verification, automated screening, and time-limited private download links gated by policyholder ownership.",
  },
  {
    icon: CheckCircle2,
    title: "Human-in-the-Loop Analytics",
    body: "Anomaly scoring surfaces early-loss or high-utilization claims as advisory indicators only. Human officers and underwriters retain 100% decision authority.",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      <section className="bg-[#0C1118] text-white py-14 sm:py-20 border-b border-white/10 bg-architectural-grid">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#EA580C]">
            Underwriting &amp; Governance Philosophy
          </p>
          <h1 className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight">
            Engineered for auditability, resilience, and zero silent failures.
          </h1>
          <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-3xl leading-relaxed">
            InsureCore separates customer portals, underwriting workflows, actuarial rating, and
            financial settlement into clear, independently verified operational stages.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14 flex-1">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CONTROLS.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="bg-white border border-[#E4E2DC] p-6 rounded-sm">
                <span className="inline-flex h-10 w-10 items-center justify-center bg-[#F7F6F2] border border-[#E4E2DC] text-[#C84B13] rounded-sm mb-4">
                  <Icon className="h-5 w-5" />
                </span>
                <h2 className="text-base font-bold text-[#0F1419]">{c.title}</h2>
                <p className="mt-2 text-sm text-[#475569] leading-relaxed">{c.body}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-12 bg-white border border-[#E4E2DC] p-6 sm:p-8 rounded-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-[#0F1419]">Inspect live coverage schedules</h3>
            <p className="text-sm text-[#475569]">
              Browse insurance product schedules or sign in to access your role-specific workspace.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/products"
              className="border border-[#E4E2DC] px-4 py-2.5 text-sm font-semibold text-[#0F1419] rounded-sm hover:border-[#0F1419]"
            >
              View Products
            </Link>
            <Link
              href="/login"
              className="bg-[#C84B13] px-5 py-2.5 text-sm font-bold text-white rounded-sm hover:bg-[#A83C0D]"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
