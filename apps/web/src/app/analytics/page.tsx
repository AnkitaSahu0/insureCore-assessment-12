"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BarChart3 } from "lucide-react";
import React from "react";
import { AppShell } from "../../components/AppShell";
import { apiFetch, formatCurrency } from "../../lib/api";

interface AnalyticsSummary {
  total_claims: number;
  total_claimed_amount: string;
  total_approved_amount: string;
  approval_rate_pct: string;
  avg_processing_hours: number;
  median_processing_hours: number;
  flagged_anomaly_count: number;
  by_status: Record<string, number>;
  by_category: {
    category: string;
    claim_count: number;
    total_claimed: string;
    total_approved: string;
    avg_claim_amount: string;
  }[];
  advisory_only: boolean;
  automated_underwriting: boolean;
  disclaimer: string;
}

export default function AnalyticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: () => apiFetch<{ data: AnalyticsSummary; source: string }>("/analytics/summary"),
  });

  const summary = data?.data;
  const maxClaimed = Math.max(
    ...(summary?.by_category.map((c) => Number(c.total_claimed)) || [1]),
    1
  );

  return (
    <AppShell
      title="Claims Analytics & Risk Intelligence"
      subtitle="Live claims volume, settlement cycle times, and advisory anomaly alerts for underwriting teams"
    >
      {summary && (
        <div className="mb-6 border border-amber-300 bg-amber-50 px-4 py-3 rounded-sm flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Advisory Guardrail Active (Automated Underwriting: {String(summary.automated_underwriting)}):</strong>{" "}
            {summary.disclaimer}
          </div>
        </div>
      )}

      {isLoading || !summary ? (
        <p className="text-sm text-[#64748B]">Computing claims analytics...</p>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Total Claims</span>
              <p className="mt-1 font-mono-num text-2xl font-extrabold">{summary.total_claims}</p>
            </div>
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Claimed Volume</span>
              <p className="mt-1 font-mono-num text-2xl font-extrabold">{formatCurrency(summary.total_claimed_amount)}</p>
            </div>
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Approved Volume</span>
              <p className="mt-1 font-mono-num text-2xl font-extrabold text-[#047857]">
                {formatCurrency(summary.total_approved_amount)}
              </p>
            </div>
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Approval Rate</span>
              <p className="mt-1 font-mono-num text-2xl font-extrabold">{summary.approval_rate_pct}%</p>
            </div>
            <div className="bg-[#0C1118] text-white p-5 rounded-sm">
              <span className="text-[11px] font-bold uppercase text-slate-400">Flagged Anomalies</span>
              <p className="mt-1 font-mono-num text-2xl font-extrabold text-[#EA580C]">
                {summary.flagged_anomaly_count}
              </p>
              <span className="text-[11px] text-slate-400">Avg cycle: {summary.avg_processing_hours}h</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#E4E2DC] p-6 rounded-sm">
              <div className="flex items-center gap-2 mb-5">
                <BarChart3 className="h-4 w-4 text-[#C84B13]" />
                <h2 className="text-sm font-bold uppercase tracking-wider">Loss Volume by Product Category</h2>
              </div>
              <div className="space-y-4">
                {summary.by_category.map((cat) => {
                  const pct = Math.max((Number(cat.total_claimed) / maxClaimed) * 100, 4);
                  return (
                    <div key={cat.category}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold text-[#0F1419]">
                          {cat.category} ({cat.claim_count} claims)
                        </span>
                        <span className="font-mono-num font-semibold text-[#475569]">
                          {formatCurrency(cat.total_claimed)} claimed • {formatCurrency(cat.total_approved)} approved
                        </span>
                      </div>
                      <div className="h-3 w-full bg-[#F7F6F2] border border-[#E4E2DC] rounded-sm overflow-hidden">
                        <div className="h-full bg-[#C84B13]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E4E2DC] p-6 rounded-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider mb-4">Status Distribution</h2>
              <div className="space-y-2.5">
                {Object.entries(summary.by_status).map(([st, count]) => (
                  <div
                    key={st}
                    className="flex items-center justify-between bg-[#F7F6F2] border border-[#E4E2DC] px-3.5 py-2.5 rounded-sm text-xs"
                  >
                    <span className="font-semibold text-[#0F1419]">{st.replace(/_/g, " ")}</span>
                    <span className="font-mono-num font-bold text-[#0F1419]">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
