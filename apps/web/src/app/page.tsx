"use client";

import {
  ArrowRight,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  HeartPulse,
  Home,
  Lock,
  Scale,
  Shield,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import React, { useMemo, useState } from "react";
import { Footer } from "../components/Footer";
import { Navbar } from "../components/Navbar";
import { formatCurrency } from "../lib/api";

const LINES = [
  {
    code: "AUTO-PRIME",
    category: "AUTO",
    shortLabel: "Motor",
    title: "Motor Prime Comprehensive",
    rate: 14.5,
    min: 100000,
    max: 2500000,
    defaultCov: 500000,
    icon: Car,
    blurb: "Zero-depreciation collision, monsoon flood cover, 24x7 roadside assistance, and third-party liability across India.",
  },
  {
    code: "HOME-SHIELD",
    category: "PROPERTY",
    shortLabel: "Home",
    title: "GrihaRaksha Home Protection",
    rate: 4.8,
    min: 500000,
    max: 10000000,
    defaultCov: 2500000,
    icon: Home,
    blurb: "Dwelling structure, household contents, fire, burst-pipe water damage, and personal liability protection.",
  },
  {
    code: "HEALTH-PLUS",
    category: "HEALTH",
    shortLabel: "Health",
    title: "AarogyaCare Health & Hospital",
    rate: 28.0,
    min: 300000,
    max: 5000000,
    defaultCov: 1000000,
    icon: HeartPulse,
    blurb: "Cashless hospitalization across network hospitals, surgical procedures, ICU care, and ambulance cover.",
  },
  {
    code: "COMM-GL",
    category: "COMMERCIAL",
    shortLabel: "Business",
    title: "VyaparShield Commercial Liability",
    rate: 11.25,
    min: 1000000,
    max: 25000000,
    defaultCov: 5000000,
    icon: Building2,
    blurb: "Third-party bodily injury, premises coverage, product liability, and legal defense for Indian enterprises.",
  },
  {
    code: "LIFE-TERM",
    category: "LIFE",
    shortLabel: "Life",
    title: "JeevanHorizon Term Life",
    rate: 2.4,
    min: 1000000,
    max: 20000000,
    defaultCov: 5000000,
    icon: Shield,
    blurb: "Level-premium family protection with critical illness rider and nominated beneficiary payout.",
  },
];

const WORKFLOW_STEPS = [
  { step: "01", title: "Quote & Rule Rating", desc: "Exact actuarial pricing under published FY 2026-27 tariff schedules with instant risk band classification." },
  { step: "02", title: "Policy Issue & Endorsements", desc: "Bind approved quotes into active policies, schedule insured family members, and process mid-term endorsements." },
  { step: "03", title: "FNOL & Evidence Vault", desc: "Claims are verified against policy effective dates, waiting periods, and exclusions before adjuster review." },
  { step: "04", title: "Verified NEFT/IMPS Settlement", desc: "Strict approval controls and single-payout guarantees prevent duplicate approvals or double disbursements." },
];

export default function HomePage() {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [coverage, setCoverage] = useState(500000);
  const [deductible, setDeductible] = useState(2500);
  const [priorClaims, setPriorClaims] = useState(0);

  const selectedLine = LINES[selectedIdx];

  const estimate = useMemo(() => {
    const base = (coverage / 1000) * selectedLine.rate;
    const dedDisc =
      deductible >= 5000 ? 0.24 : deductible >= 2500 ? 0.18 : deductible >= 1000 ? 0.11 : deductible >= 500 ? 0.05 : 0;
    const claimsMult = 1 + priorClaims * 0.14;
    const subtotal = Math.max(base * 0.95 * claimsMult * (1 - dedDisc), 500);
    const adminFee = 150;
    const tax = subtotal * 0.18;
    const annual = subtotal + adminFee + tax;
    return {
      annual: annual.toFixed(2),
      monthly: (annual / 12).toFixed(2),
      tax: tax.toFixed(2),
      subtotal: subtotal.toFixed(2),
    };
  }, [coverage, deductible, priorClaims, selectedLine]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      {/* Hero Section */}
      <section className="relative bg-[#0C1118] text-white bg-architectural-grid border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 border border-white/15 bg-white/5 px-3 py-1 rounded-sm text-xs font-semibold tracking-wider uppercase text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5 text-[#C84B13]" />
                Transparent Underwriting &amp; Claims Assurance
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.06] text-white">
                Insurance operations built on{" "}
                <span className="text-[#EA580C]">verifiable rules</span>, not guesswork.
              </h1>

              <p className="max-w-2xl text-base sm:text-lg text-slate-300 leading-relaxed">
                InsureCore unifies quote rating, policy issuance, mid-term endorsements, evidence
                verification, appeals, and settlement payouts into one auditable platform for Indian
                policyholders, agents, underwriters, claims officers, and finance teams.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Link
                  href="/quotes/new"
                  className="inline-flex items-center gap-2 bg-[#C84B13] hover:bg-[#A83C0D] px-6 py-3.5 text-sm font-bold text-white rounded-sm transition-colors"
                >
                  Calculate Official Quote
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/products"
                  className="inline-flex items-center gap-2 border border-white/20 hover:border-white/40 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white rounded-sm transition-colors"
                >
                  Explore Coverage Lines
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-white/10">
                <div>
                  <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">5 Lines</p>
                  <p className="text-xs text-slate-400">Motor, Home, Health, GL, Life</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">100% Exact</p>
                  <p className="text-xs text-slate-400">Zero tariff rounding drift</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl sm:text-2xl font-bold text-emerald-400">1× Payout</p>
                  <p className="text-xs text-slate-400">Protected settlement lock</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">6 Roles</p>
                  <p className="text-xs text-slate-400">Strict account isolation</p>
                </div>
              </div>
            </div>

            {/* Live Instant Estimator Card */}
            <div className="lg:col-span-5 bg-white text-[#0F1419] rounded-sm border border-[#E4E2DC] shadow-2xl overflow-hidden">
              <div className="bg-[#141B26] text-white px-5 py-4 flex items-center justify-between border-b border-white/10">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                    Instant Premium Calculator
                  </p>
                  <h2 className="text-base font-bold">{selectedLine.title}</h2>
                </div>
                <span className="text-[11px] font-semibold bg-white/10 px-2.5 py-1 rounded-sm text-slate-200 shrink-0">
                  FY 2026–27
                </span>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                    Select Insurance Plan
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {LINES.map((line, i) => (
                      <button
                        key={line.code}
                        type="button"
                        onClick={() => {
                          setSelectedIdx(i);
                          setCoverage(line.defaultCov);
                        }}
                        className={`py-2 px-1.5 text-xs font-bold rounded-sm border transition-colors ${
                          selectedIdx === i
                            ? "bg-[#0C1118] text-white border-[#0C1118]"
                            : "bg-[#F7F6F2] text-[#475569] border-[#E4E2DC] hover:border-[#0F1419]"
                        }`}
                      >
                        {line.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-bold uppercase tracking-wider text-[#64748B]">
                      Sum Insured
                    </span>
                    <span className="font-mono-num font-bold text-sm text-[#0F1419]">
                      {formatCurrency(coverage)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedLine.min}
                    max={selectedLine.max}
                    step={50000}
                    value={coverage}
                    onChange={(e) => setCoverage(Number(e.target.value))}
                    className="w-full accent-[#C84B13] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[#64748B] font-mono-num">
                    <span>{formatCurrency(selectedLine.min)}</span>
                    <span>{formatCurrency(selectedLine.max)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                      Deductible
                    </label>
                    <select
                      value={deductible}
                      onChange={(e) => setDeductible(Number(e.target.value))}
                      className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-sm font-semibold rounded-sm"
                    >
                      <option value={250}>₹250</option>
                      <option value={500}>₹500 (5% off)</option>
                      <option value={1000}>₹1,000 (11% off)</option>
                      <option value={2500}>₹2,500 (18% off)</option>
                      <option value={5000}>₹5,000 (24% off)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                      Prior Claims (3 yr)
                    </label>
                    <select
                      value={priorClaims}
                      onChange={(e) => setPriorClaims(Number(e.target.value))}
                      className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-sm font-semibold rounded-sm"
                    >
                      <option value={0}>0 (No-Claim Bonus)</option>
                      <option value={1}>1 Claim</option>
                      <option value={2}>2 Claims</option>
                      <option value={3}>3+ (Underwriter Review)</option>
                    </select>
                  </div>
                </div>

                <div className="bg-[#F7F6F2] border border-[#E4E2DC] p-4 rounded-sm flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      Estimated Annual Premium
                    </p>
                    <p className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#0F1419]">
                      {formatCurrency(estimate.annual)}
                    </p>
                    <p className="text-xs text-[#64748B] font-mono-num mt-0.5">
                      Incl. ₹150.00 fee &amp; {formatCurrency(estimate.tax)} GST (18%)
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      Monthly Option
                    </p>
                    <p className="font-mono-num text-base font-bold text-[#047857]">
                      {formatCurrency(estimate.monthly)}/mo
                    </p>
                  </div>
                </div>

                <Link
                  href={`/quotes/new?category=${selectedLine.category}&coverage=${coverage}&deductible=${deductible}`}
                  className="flex w-full items-center justify-center gap-2 bg-[#C84B13] hover:bg-[#A83C0D] px-5 py-3 text-sm font-bold text-white rounded-sm transition-colors"
                >
                  Proceed to Official Quote
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Coverage Products Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#C84B13]">
              Underwritten Product Portfolio
            </p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F1419]">
              Five specialized lines with explicit exclusions
            </h2>
          </div>
          <Link
            href="/products"
            className="text-sm font-bold text-[#0F1419] hover:text-[#C84B13] inline-flex items-center gap-1.5"
          >
            Compare full product schedules
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {LINES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.code}
                className="bg-white border border-[#E4E2DC] p-6 rounded-sm flex flex-col justify-between hover:border-[#0F1419] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="flex h-10 w-10 items-center justify-center bg-[#F7F6F2] border border-[#E4E2DC] text-[#0F1419] rounded-sm">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono-num text-xs font-semibold px-2.5 py-1 bg-[#F7F6F2] border border-[#E4E2DC] text-[#475569] rounded-sm">
                      {item.code}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0F1419]">{item.title}</h3>
                  <p className="mt-2 text-sm text-[#475569] leading-relaxed">{item.blurb}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-[#E4E2DC] flex items-center justify-between">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
                      Base Rate / ₹1,000
                    </p>
                    <p className="font-mono-num text-base font-bold text-[#0F1419]">
                      ₹{item.rate.toFixed(2)}
                    </p>
                  </div>
                  <Link
                    href={`/quotes/new?category=${item.category}`}
                    className="text-xs font-bold uppercase tracking-wider text-[#C84B13] hover:text-[#A83C0D] inline-flex items-center gap-1"
                  >
                    Price Quote
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}

          {/* Governance Card */}
          <div className="bg-[#0C1118] text-white p-6 rounded-sm flex flex-col justify-between border border-white/10">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center bg-[#C84B13] text-white rounded-sm mb-4">
                <Scale className="h-5 w-5" />
              </span>
              <h3 className="text-lg font-bold">Deterministic Claims Governance</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Every claim undergoes effective-date verification, exclusion screening, completeness
                audit, and single-payout ledger protection.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-white/10">
              <Link
                href="/about"
                className="text-xs font-bold uppercase tracking-wider text-amber-300 hover:text-white inline-flex items-center gap-1"
              >
                Read Underwriting Controls
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Lifecycle Architecture Strip */}
      <section className="border-y border-[#E4E2DC] bg-white bg-paper-grid py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#C84B13]">
              End-to-End Lifecycle
            </p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F1419]">
              Built for every stakeholder from quote to settled disbursement
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="bg-[#F7F6F2] border border-[#E4E2DC] p-5 rounded-sm">
                <span className="font-mono-num text-xs font-bold text-[#C84B13]">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 text-base font-bold text-[#0F1419]">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#475569]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Operational Guarantees */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm">
            <Lock className="h-6 w-6 text-[#047857] mb-3" />
            <h3 className="text-base font-bold text-[#0F1419]">Record-Level Access Security</h3>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Encrypted session control, 6-role operational isolation, and time-limited private
              evidence access ensure policyholders never view third-party records.
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm">
            <CheckCircle2 className="h-6 w-6 text-[#C84B13] mb-3" />
            <h3 className="text-base font-bold text-[#0F1419]">Zero Double-Payout Guarantee</h3>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Strict concurrent approval locks and unique settlement ledger guarantees ensure a
              claim can never be approved or disbursed twice.
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm">
            <Clock className="h-6 w-6 text-[#0F1419] mb-3" />
            <h3 className="text-base font-bold text-[#0F1419]">Advisory Risk Intelligence</h3>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Automated cycle-time SLA tracking and anomaly alerts assist claims officers—never
              issuing unsupervised automated claim rejections.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-16">
        <div className="bg-[#0C1118] text-white p-8 sm:p-12 rounded-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-white/10">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Ready to issue a policy or manage claims?
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Sign in with your assigned InsureCore staff or policyholder credentials, or create a
              new policyholder account in seconds.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="bg-[#C84B13] hover:bg-[#A83C0D] px-6 py-3 text-sm font-bold text-white rounded-sm transition-colors"
            >
              Sign In to Workspace
            </Link>
            <Link
              href="/register"
              className="border border-white/20 hover:border-white/40 px-6 py-3 text-sm font-semibold text-white rounded-sm transition-colors"
            >
              Register Policyholder
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
