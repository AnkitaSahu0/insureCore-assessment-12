"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../lib/api";

interface RenewalRow {
  id: string;
  policy_id: string;
  policy_number: string;
  product_name: string;
  policyholder_name: string;
  proposed_effective_date: string;
  proposed_expiry_date: string;
  current_premium: string;
  proposed_premium: string;
  rule_version: string;
  eligibility_notes: string;
  status: string;
}

export default function RenewalsPage() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["renewals"],
    queryFn: () => apiFetch<{ data: RenewalRow[] }>("/policies/renewals/all"),
  });

  const acceptMutation = useMutation({
    mutationFn: ({ policyId, renewalId }: { policyId: string; renewalId: string }) =>
      apiFetch<{ data: { policy_number: string } }>(`/policies/${policyId}/renewals/${renewalId}/accept`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      setFeedback(`Renewal accepted! New policy ${res.data.policy_number} is now active.`);
      qc.invalidateQueries({ queryKey: ["renewals"] });
      qc.invalidateQueries({ queryKey: ["policies"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Failed to accept renewal."),
  });

  return (
    <AppShell
      title="Policy Renewals Center"
      subtitle="Upcoming expirations re-rated under current coverage schedules"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {isLoading && <p className="text-sm text-[#64748B]">Loading renewals...</p>}
        {data?.data.map((r) => (
          <div key={r.id} className="bg-white border border-[#E4E2DC] p-6 rounded-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <Link href={`/policies/${r.policy_id}`} className="font-mono-num text-xs font-bold text-[#C84B13] hover:underline">
                  {r.policy_number}
                </Link>
                <StatusBadge status={r.status} />
              </div>
              <h2 className="text-lg font-bold text-[#0F1419]">{r.product_name}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">Policyholder: {r.policyholder_name}</p>
              <p className="mt-3 text-xs text-[#475569] leading-relaxed">{r.eligibility_notes}</p>

              <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-[#E4E2DC] text-xs">
                <div>
                  <span className="text-[#64748B] block">Current Premium</span>
                  <span className="font-mono-num font-semibold">{formatCurrency(r.current_premium)}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Renewal Premium</span>
                  <span className="font-mono-num font-bold text-[#047857]">{formatCurrency(r.proposed_premium)}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">New Term</span>
                  <span className="font-mono-num text-[11px]">
                    {formatDate(r.proposed_effective_date)} → {formatDate(r.proposed_expiry_date)}
                  </span>
                </div>
              </div>
            </div>

            {r.status === "OFFERED" && (
              <div className="mt-5 pt-4 border-t border-[#E4E2DC] flex justify-end">
                <button
                  type="button"
                  onClick={() => acceptMutation.mutate({ policyId: r.policy_id, renewalId: r.id })}
                  className="bg-[#047857] hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold rounded-sm"
                >
                  Accept &amp; Issue Renewal Policy
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  );
}
