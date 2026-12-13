"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardCheck, FileCheck2, FileText, ShieldAlert, Wallet } from "lucide-react";
import Link from "next/link";
import React from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, formatCurrency, formatDate } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { Claim, Policy, Quote } from "../../lib/types";

export default function DashboardPage() {
  const { user } = useAuth();

  const overviewQuery = useQuery({
    queryKey: ["dashboard-overview"],
    queryFn: () =>
      apiFetch<{
        data: {
          policiesTotal: number;
          policiesActive: number;
          quotesTotal: number;
          quotesPendingUnderwriting: number;
          claimsTotal: number;
          claimsOpenReview: number;
          claimsAwaitingSettlement: number;
          claimsSettled: number;
          totalClaimedVolume: string;
          totalSettledPaid: string;
          settlementsCount: number;
        };
      }>("/analytics/dashboard-overview"),
  });

  const policiesQuery = useQuery({
    queryKey: ["policies", "recent"],
    queryFn: () => apiFetch<{ data: Policy[] }>("/policies?limit=5"),
  });

  const claimsQuery = useQuery({
    queryKey: ["claims", "recent"],
    queryFn: () => apiFetch<{ data: Claim[] }>("/claims?limit=5"),
  });

  const quotesQuery = useQuery({
    queryKey: ["quotes", "recent"],
    queryFn: () => apiFetch<{ data: Quote[] }>("/quotes?limit=5"),
  });

  const ov = overviewQuery.data?.data;

  return (
    <AppShell
      title={`Welcome back, ${user?.fullName || "Member"}`}
      subtitle={`Workspace role: ${user?.role.replace(/_/g, " ")} • KYC Status: ${user?.kycStatus}`}
      actions={
        <>
          <Link
            href="/quotes/new"
            className="bg-[#0C1118] hover:bg-[#1E293B] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
          >
            New Quote
          </Link>
          <Link
            href="/claims/new"
            className="bg-[#C84B13] hover:bg-[#A83C0D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
          >
            Submit Claim
          </Link>
        </>
      }
    >
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
          <div className="flex items-center justify-between text-[#64748B]">
            <span className="text-xs font-bold uppercase tracking-wider">Active Policies</span>
            <FileCheck2 className="h-4 w-4 text-[#047857]" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-[#0F1419]">
            {ov?.policiesActive ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {ov?.policiesTotal ?? 0} total policies on record
          </p>
        </div>

        <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
          <div className="flex items-center justify-between text-[#64748B]">
            <span className="text-xs font-bold uppercase tracking-wider">Quotes &amp; Referrals</span>
            <FileText className="h-4 w-4 text-[#C84B13]" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-[#0F1419]">
            {ov?.quotesTotal ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {ov?.quotesPendingUnderwriting ?? 0} awaiting underwriting review
          </p>
        </div>

        <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
          <div className="flex items-center justify-between text-[#64748B]">
            <span className="text-xs font-bold uppercase tracking-wider">Open Claims</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-[#0F1419]">
            {ov?.claimsOpenReview ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {ov?.claimsAwaitingSettlement ?? 0} approved awaiting settlement
          </p>
        </div>

        <div className="bg-[#0C1118] text-white border border-white/10 p-5 rounded-sm">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Settled Disbursements</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-white">
            {ov ? formatCurrency(ov.totalSettledPaid) : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Across {ov?.settlementsCount ?? 0} idempotent payouts
          </p>
        </div>
      </div>

      {/* Main Split Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Claims */}
        <div className="lg:col-span-7 bg-white border border-[#E4E2DC] rounded-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#C84B13]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                Recent Claims Activity
              </h2>
            </div>
            <Link href="/claims" className="text-xs font-bold text-[#C84B13] hover:underline inline-flex items-center gap-1">
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[#E4E2DC]">
            {claimsQuery.isLoading && (
              <p className="p-6 text-sm text-[#64748B]">Loading claims ledger...</p>
            )}
            {!claimsQuery.isLoading && (claimsQuery.data?.data.length || 0) === 0 && (
              <p className="p-6 text-sm text-[#64748B]">No claims filed yet.</p>
            )}
            {claimsQuery.data?.data.map((claim) => (
              <Link
                key={claim.id}
                href={`/claims/${claim.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-4 hover:bg-[#F7F6F2] transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num text-xs font-bold text-[#0F1419]">
                      {claim.claim_number}
                    </span>
                    <StatusBadge status={claim.status} />
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0F1419]">{claim.incident_type}</p>
                  <p className="text-xs text-[#64748B]">
                    Policy {claim.policy_number} • Loss date {formatDate(claim.incident_date)}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="font-mono-num text-sm font-bold text-[#0F1419]">
                    {formatCurrency(claim.claimed_amount)}
                  </p>
                  {claim.approved_amount !== null && (
                    <p className="font-mono-num text-xs text-[#047857]">
                      Approved: {formatCurrency(claim.approved_amount)}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Policies & Quotes */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                Policies Portfolio
              </h2>
              <Link href="/policies" className="text-xs font-bold text-[#C84B13] hover:underline">
                All Policies
              </Link>
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {policiesQuery.data?.data.map((pol) => (
                <Link
                  key={pol.id}
                  href={`/policies/${pol.id}`}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-[#F7F6F2]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs font-bold text-[#0F1419]">
                        {pol.policy_number}
                      </span>
                      <StatusBadge status={pol.status} />
                    </div>
                    <p className="text-xs text-[#64748B] truncate mt-0.5">
                      {pol.product_name} • Exp {formatDate(pol.expiry_date)}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[#0F1419] shrink-0">
                    {formatCurrency(pol.coverage_amount)}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                Recent Quotes
              </h2>
              <Link href="/quotes" className="text-xs font-bold text-[#C84B13] hover:underline">
                All Quotes
              </Link>
            </div>
            <div className="divide-y divide-[#E4E2DC]">
              {quotesQuery.data?.data.map((q) => (
                <div key={q.id} className="flex items-center justify-between px-5 py-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs font-bold text-[#0F1419]">
                        {q.quote_number}
                      </span>
                      <StatusBadge status={q.status} />
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {q.product_name} • Risk {q.risk_band}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[#0F1419]">
                    {formatCurrency(q.calculated_premium)}/yr
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
