"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Calculator, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { Footer } from "../../../components/Footer";
import { Navbar } from "../../../components/Navbar";
import { StatusBadge } from "../../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import type { Product } from "../../../lib/types";

interface PricingPreview {
  product_code: string;
  rule_version: string;
  risk_band: string;
  annual_premium: string;
  monthly_equivalent: string;
  requires_underwriter_review: boolean;
  breakdown: Record<string, string>;
}

export default function NewQuotePage() {
  const { user } = useAuth();
  const router = useRouter();

  const { data: prodResp } = useQuery({
    queryKey: ["products"],
    queryFn: () => apiFetch<{ data: Product[] }>("/products", { skipAuth: true }),
  });

  const products = prodResp?.data || [];
  const [productId, setProductId] = useState("");
  const [coverageAmount, setCoverageAmount] = useState(100000);
  const [deductibleAmount, setDeductibleAmount] = useState(1000);
  const [ruleVersion, setRuleVersion] = useState<"2026.1.0" | "2026.2.0">("2026.1.0");
  const [ageBand, setAgeBand] = useState<"UNDER_25" | "25_TO_34" | "35_TO_54" | "55_TO_69" | "70_PLUS">("35_TO_54");
  const [priorClaimsCount, setPriorClaimsCount] = useState(0);
  const [locationTier, setLocationTier] = useState<"TIER_1" | "TIER_2" | "TIER_3">("TIER_2");
  const [safetyDiscount, setSafetyDiscount] = useState(false);

  const [preview, setPreview] = useState<PricingPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (products.length > 0 && !productId) {
      setProductId(products[0].id);
      setCoverageAmount(Math.max(Number(products[0].min_coverage), 100000));
      setDeductibleAmount(Number(products[0].default_deductible));
    }
  }, [products, productId]);

  const selectedProduct = products.find((p) => p.id === productId);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ data: PricingPreview }>("/quotes/preview", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({
          productId,
          coverageAmount,
          deductibleAmount,
          ruleVersion,
          ageBand,
          priorClaimsCount,
          locationTier,
          safetyDiscount,
        }),
      });
      setPreview(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Calculation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOfficialQuote = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await apiFetch("/quotes", {
        method: "POST",
        body: JSON.stringify({
          productId,
          coverageAmount,
          deductibleAmount,
          ruleVersion,
          ageBand,
          priorClaimsCount,
          locationTier,
          safetyDiscount,
        }),
      });
      router.push("/quotes");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to save quote.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      <section className="bg-[#0C1118] text-white py-10 border-b border-white/10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#EA580C]">
              Actuarial Tariff Rating Schedule
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight">
              Official Quote Calculator
            </h1>
          </div>
          {user && (
            <Link
              href="/quotes"
              className="border border-white/20 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-white/10"
            >
              Back to Quotes Pipeline
            </Link>
          )}
        </div>
      </section>

      <main className="mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-10 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleCalculate}
            className="lg:col-span-7 bg-white border border-[#E4E2DC] p-6 sm:p-8 rounded-sm space-y-5"
          >
            {error && (
              <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 rounded-sm">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Insurance Product
                </label>
                <select
                  value={productId}
                  onChange={(e) => {
                    const next = products.find((p) => p.id === e.target.value);
                    setProductId(e.target.value);
                    if (next) {
                      setCoverageAmount(Math.max(Number(next.min_coverage), 100000));
                      setDeductibleAmount(Number(next.default_deductible));
                    }
                  }}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-semibold rounded-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Rating Rule Version
                </label>
                <select
                  value={ruleVersion}
                  onChange={(e) => setRuleVersion(e.target.value as "2026.1.0" | "2026.2.0")}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num font-semibold rounded-sm"
                >
                  <option value="2026.1.0">2026.1.0 (Standard)</option>
                  <option value="2026.2.0">2026.2.0 (Mid-Year Schedule)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Sum Insured (₹)
                </label>
                <input
                  type="number"
                  min={selectedProduct ? Number(selectedProduct.min_coverage) : 1000}
                  max={selectedProduct ? Number(selectedProduct.max_coverage) : 25000000}
                  step={5000}
                  value={coverageAmount}
                  onChange={(e) => setCoverageAmount(Number(e.target.value))}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num font-semibold rounded-sm"
                />
                {selectedProduct && (
                  <p className="mt-1 text-[11px] text-[#64748B] font-mono-num">
                    Range: {formatCurrency(selectedProduct.min_coverage)} – {formatCurrency(selectedProduct.max_coverage)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Deductible (₹)
                </label>
                <select
                  value={deductibleAmount}
                  onChange={(e) => setDeductibleAmount(Number(e.target.value))}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num font-semibold rounded-sm"
                >
                  <option value={0}>₹0 (Zero Deductible)</option>
                  <option value={250}>₹250</option>
                  <option value={500}>₹500</option>
                  <option value={1000}>₹1,000</option>
                  <option value={2500}>₹2,500</option>
                  <option value={5000}>₹5,000</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Age Band
                </label>
                <select
                  value={ageBand}
                  onChange={(e) => setAgeBand(e.target.value as typeof ageBand)}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm"
                >
                  <option value="UNDER_25">Under 25</option>
                  <option value="25_TO_34">25 – 34</option>
                  <option value="35_TO_54">35 – 54</option>
                  <option value="55_TO_69">55 – 69</option>
                  <option value="70_PLUS">70+</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Location Risk Tier
                </label>
                <select
                  value={locationTier}
                  onChange={(e) => setLocationTier(e.target.value as typeof locationTier)}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm"
                >
                  <option value="TIER_1">Tier 1 (Metro High)</option>
                  <option value="TIER_2">Tier 2 (Suburban)</option>
                  <option value="TIER_3">Tier 3 (Low Density)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Prior Claims (3 yr)
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={priorClaimsCount}
                  onChange={(e) => setPriorClaimsCount(Number(e.target.value))}
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num rounded-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#0F1419] cursor-pointer">
              <input
                type="checkbox"
                checked={safetyDiscount}
                onChange={(e) => setSafetyDiscount(e.target.checked)}
                className="h-4 w-4 accent-[#C84B13]"
              />
              Apply verified safety / telematics / alarm mitigation discount (-6%)
            </label>

            <button
              type="submit"
              disabled={busy || !productId}
              className="w-full flex items-center justify-center gap-2 bg-[#0C1118] hover:bg-[#1E293B] px-5 py-3 text-sm font-bold text-white rounded-sm transition-colors"
            >
              <Calculator className="h-4 w-4" />
              {busy ? "Calculating..." : "Calculate Official Premium"}
            </button>
          </form>

          {/* Quote Result Card */}
          <div className="lg:col-span-5 bg-white border border-[#E4E2DC] rounded-sm overflow-hidden">
            <div className="bg-[#141B26] text-white px-6 py-4 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider">Rated Quote Summary</h2>
              {preview && <StatusBadge status={preview.risk_band} />}
            </div>

            <div className="p-6">
              {!preview ? (
                <p className="text-sm text-[#64748B]">
                  Configure coverage parameters and click <strong>Calculate Official Premium</strong>{" "}
                  to generate a rule-versioned pricing breakdown.
                </p>
              ) : (
                <div className="space-y-5">
                  <div className="bg-[#F7F6F2] border border-[#E4E2DC] p-4 rounded-sm flex items-end justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                        Annual Premium
                      </p>
                      <p className="font-mono-num text-3xl font-extrabold text-[#0F1419]">
                        {formatCurrency(preview.annual_premium)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                        Monthly Equivalent
                      </p>
                      <p className="font-mono-num text-base font-bold text-[#047857]">
                        {formatCurrency(preview.monthly_equivalent)}/mo
                      </p>
                    </div>
                  </div>

                  {preview.requires_underwriter_review && (
                    <div className="border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 rounded-sm">
                      High coverage limit, elevated risk band, or claim history will route this
                      quote to <strong>Underwriter Review</strong> before binding.
                    </div>
                  )}

                  <div className="space-y-2 text-xs border-t border-[#E4E2DC] pt-4">
                    {Object.entries(preview.breakdown).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="text-[#64748B] capitalize">{k.replace(/_/g, " ")}</span>
                        <span className="font-mono-num font-semibold text-[#0F1419]">{v}</span>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveOfficialQuote}
                    className="w-full flex items-center justify-center gap-2 bg-[#C84B13] hover:bg-[#A83C0D] px-5 py-3 text-sm font-bold text-white rounded-sm transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {user ? "Save Official Quote to Pipeline" : "Sign In to Save & Bind Quote"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
