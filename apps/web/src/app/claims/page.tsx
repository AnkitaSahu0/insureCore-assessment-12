"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, formatCurrency, formatDate } from "../../lib/api";
import type { Claim } from "../../lib/types";

export default function ClaimsPage() {
  const [status, setStatus] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["claims", status],
    queryFn: () =>
      apiFetch<{ data: Claim[] }>(`/claims${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  });

  return (
    <AppShell
      title="Claims Ledger"
      subtitle="Track First Notice of Loss submissions, evidence completeness, assessments, and payouts"
      actions={
        <Link
          href="/claims/new"
          className="bg-[#C84B13] hover:bg-[#A83C0D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
        >
          Submit New Claim
        </Link>
      }
    >
      <div className="flex flex-wrap gap-2 mb-5">
        {["", "SUBMITTED", "COMPLETENESS_CHECK", "UNDER_REVIEW", "APPROVED", "REJECTED", "APPEALED", "SETTLED"].map(
          (st) => (
            <button
              key={st || "ALL"}
              type="button"
              onClick={() => setStatus(st)}
              className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm border ${
                status === st
                  ? "bg-[#0C1118] text-white border-[#0C1118]"
                  : "bg-white text-[#475569] border-[#E4E2DC]"
              }`}
            >
              {st ? st.replace(/_/g, " ") : "All Claims"}
            </button>
          )
        )}
      </div>

      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Claim #</th>
              <th className="py-3 px-4">Policy / Line</th>
              <th className="py-3 px-4">Incident</th>
              <th className="py-3 px-4">Claimed</th>
              <th className="py-3 px-4">Approved Net</th>
              <th className="py-3 px-4">Anomaly</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Workspace</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-sm">
            {isLoading && (
              <tr><td colSpan={8} className="p-6 text-center text-[#64748B]">Loading claims...</td></tr>
            )}
            {data?.data.map((c) => (
              <tr key={c.id} className="hover:bg-[#F7F6F2]/60">
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold text-[#0F1419]">
                  {c.claim_number}
                  <div className="text-[11px] font-normal text-[#64748B]">Loss {formatDate(c.incident_date)}</div>
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <div className="font-mono-num font-bold text-[#0F1419]">{c.policy_number}</div>
                  <div className="text-[#64748B]">{c.product_name}</div>
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <div className="font-semibold text-[#0F1419]">{c.incident_type}</div>
                  <div className="text-[#64748B]">{c.incident_location}</div>
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold">
                  {formatCurrency(c.claimed_amount)}
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold text-[#047857]">
                  {c.approved_amount !== null ? formatCurrency(c.approved_amount) : "—"}
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs">
                  <span
                    className={`px-2 py-0.5 rounded-sm font-bold ${
                      Number(c.anomaly_score) >= 30
                        ? "bg-amber-100 text-amber-900"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {c.anomaly_score}
                  </span>
                </td>
                <td className="py-3.5 px-4"><StatusBadge status={c.status} /></td>
                <td className="py-3.5 px-4 text-right">
                  <Link
                    href={`/claims/${c.id}`}
                    className="inline-block bg-[#0C1118] hover:bg-[#C84B13] text-white px-3 py-1.5 text-xs font-bold rounded-sm transition-colors"
                  >
                    Open Case
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
