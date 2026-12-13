"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";
import { Footer } from "../../components/Footer";
import { Navbar } from "../../components/Navbar";
import { apiFetch, formatCurrency } from "../../lib/api";
import type { Product } from "../../lib/types";

export default function ProductsPage() {
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  const { data, isLoading, error } = useQuery({
    queryKey: ["products"],
    queryFn: () => apiFetch<{ data: Product[] }>("/products", { skipAuth: true }),
  });

  const products = (data?.data || []).filter(
    (p) => categoryFilter === "ALL" || p.category === categoryFilter
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      <section className="bg-[#0C1118] text-white py-12 border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#EA580C]">
            Coverage Catalog &amp; Rule Schedules
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
            Insurance Products &amp; Explicit Exclusions
          </h1>
          <p className="mt-2 text-sm text-slate-300 max-w-2xl">
            Every product defines transparent base rates, coverage ceilings, waiting periods,
            required claim evidence, and hard-enforced exclusions.
          </p>
        </div>
      </section>

      <main className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-10 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div className="flex flex-wrap gap-2">
            {["ALL", "AUTO", "PROPERTY", "HEALTH", "COMMERCIAL", "LIFE"].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm border transition-colors ${
                  categoryFilter === cat
                    ? "bg-[#0C1118] text-white border-[#0C1118]"
                    : "bg-white text-[#475569] border-[#E4E2DC] hover:border-[#0F1419]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <Link
            href="/quotes/new"
            className="bg-[#C84B13] hover:bg-[#A83C0D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
          >
            Open Quote Calculator
          </Link>
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 bg-white border border-[#E4E2DC] rounded-sm animate-pulse p-6" />
            ))}
          </div>
        )}

        {error && (
          <div className="bg-white border border-red-200 p-6 rounded-sm text-sm text-red-700">
            Unable to load live product catalog from API. Ensure the backend service is running on port 4000.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {products.map((prod) => (
            <article
              key={prod.id}
              className="bg-white border border-[#E4E2DC] rounded-sm p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#C84B13]">
                      {prod.category}
                    </span>
                    <h2 className="text-xl font-extrabold text-[#0F1419]">{prod.name}</h2>
                  </div>
                  <div className="text-right">
                    <span className="font-mono-num text-xs font-bold bg-[#F7F6F2] border border-[#E4E2DC] px-2.5 py-1 rounded-sm">
                      {prod.code}
                    </span>
                    <p className="mt-1 font-mono-num text-[11px] text-[#64748B]">
                      Rule {prod.rule_version}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-[#475569] leading-relaxed mb-5">{prod.description}</p>

                <div className="grid grid-cols-3 gap-3 bg-[#F7F6F2] border border-[#E4E2DC] p-3.5 rounded-sm mb-5">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Rate / ₹1,000
                    </p>
                    <p className="font-mono-num text-sm font-bold text-[#0F1419]">
                      ₹{prod.base_annual_rate}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Coverage Band
                    </p>
                    <p className="font-mono-num text-xs font-bold text-[#0F1419]">
                      {formatCurrency(prod.min_coverage)} – {formatCurrency(prod.max_coverage)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Waiting Period
                    </p>
                    <p className="font-mono-num text-sm font-bold text-[#0F1419]">
                      {prod.waiting_period_days ?? 0} days
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-bold uppercase tracking-wider text-[#64748B] mb-1.5 flex items-center gap-1">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#C84B13]" />
                      Explicit Exclusions
                    </p>
                    <ul className="space-y-1 text-[#475569]">
                      {(prod.exclusions || []).map((ex) => (
                        <li key={ex} className="capitalize">• {ex}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-bold uppercase tracking-wider text-[#64748B] mb-1.5 flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#047857]" />
                      Required Claim Evidence
                    </p>
                    <ul className="space-y-1 text-[#475569]">
                      {(prod.required_evidence || []).map((ev) => (
                        <li key={ev} className="font-mono-num text-[11px]">• {ev}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#E4E2DC] flex items-center justify-between">
                <span className="text-xs text-[#64748B]">
                  Default deductible:{" "}
                  <strong className="font-mono-num text-[#0F1419]">
                    {formatCurrency(prod.default_deductible)}
                  </strong>
                </span>
                <Link
                  href={`/quotes/new?productId=${prod.id}`}
                  className="inline-flex items-center gap-1.5 bg-[#0C1118] hover:bg-[#C84B13] px-4 py-2 text-xs font-bold text-white rounded-sm transition-colors"
                >
                  Configure Quote
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
