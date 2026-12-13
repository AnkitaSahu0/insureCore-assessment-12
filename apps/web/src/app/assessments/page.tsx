"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import React from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, formatCurrency, formatDate } from "../../lib/api";
import type { Claim } from "../../lib/types";

export default function AssessmentsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["claims", "assessment-queue"],
    queryFn: () => apiFetch<{ data: Claim[] }>("/claims"),
  });

  const queue = (data?.data || []).filter((c) =>
    ["SUBMITTED", "COMPLETENESS_CHECK", "UNDER_REVIEW", "APPEALED"].includes(c.status)
  );

  return (
    <AppShell
      title="Claims Assessment Workbench"
      subtitle="Claims awaiting completeness verification, exclusion review, or adjudication"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {isLoading && <p className="text-sm text-[#64748B]">Loading assessment queue...</p>}
        {!isLoading && queue.length === 0 && (
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm text-sm text-[#64748B]">
            No open claims awaiting review.
          </div>
        )}
        {queue.map((c) => (
          <div key={c.id} className="bg-white border border-[#E4E2DC] p-5 rounded-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono-num text-xs font-bold text-[#0F1419]">{c.claim_number}</span>
                <StatusBadge status={c.status} />
              </div>
              <h2 className="text-base font-bold text-[#0F1419]">{c.incident_type}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Policy {c.policy_number} • Loss {formatDate(c.incident_date)} • Claimant {c.claimant_name}
              </p>
              <p className="mt-3 text-xs text-[#475569] line-clamp-2">{c.description}</p>
              <div className="mt-4 flex items-center gap-4 text-xs font-mono-num">
                <span>Claimed: <strong>{formatCurrency(c.claimed_amount)}</strong></span>
                <span>Anomaly: <strong>{c.anomaly_score}</strong></span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-[#E4E2DC] flex justify-end">
              <Link
                href={`/claims/${c.id}`}
                className="bg-[#C84B13] hover:bg-[#A83C0D] text-white px-4 py-2 text-xs font-bold rounded-sm"
              >
                Assess Claim Case →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
