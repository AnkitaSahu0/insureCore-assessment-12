"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

interface EndorsementRow {
  id: string;
  policy_id: string;
  policy_number: string;
  requested_by_name: string;
  endorsement_type: string;
  reason: string;
  premium_delta: string;
  status: string;
  created_at: string;
}

export default function EndorsementsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["endorsements"],
    queryFn: () => apiFetch<{ data: EndorsementRow[] }>("/policies/endorsements/all"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ policyId, id, decision }: { policyId: string; id: string; decision: "APPROVED" | "REJECTED" }) =>
      apiFetch(`/policies/${policyId}/endorsements/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      setFeedback("Endorsement decision applied.");
      qc.invalidateQueries({ queryKey: ["endorsements"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Action failed."),
  });

  const canReview = user && ["UNDERWRITER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title="Policy Endorsements"
      subtitle="Mid-term coverage adjustments, deductible updates, and insured party additions"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Policy #</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Reason</th>
              <th className="py-3 px-4">Requested By</th>
              <th className="py-3 px-4">Premium Delta</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-sm">
            {isLoading && (
              <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">Loading endorsements...</td></tr>
            )}
            {data?.data.map((row) => (
              <tr key={row.id}>
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold">
                  <Link href={`/policies/${row.policy_id}`} className="text-[#C84B13] hover:underline">
                    {row.policy_number}
                  </Link>
                </td>
                <td className="py-3.5 px-4 text-xs font-semibold">{row.endorsement_type.replace(/_/g, " ")}</td>
                <td className="py-3.5 px-4 text-xs text-[#475569] max-w-xs">{row.reason}</td>
                <td className="py-3.5 px-4 text-xs">{row.requested_by_name}</td>
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold">
                  {formatCurrency(row.premium_delta)}
                </td>
                <td className="py-3.5 px-4"><StatusBadge status={row.status} /></td>
                <td className="py-3.5 px-4 text-right space-x-2">
                  {canReview && row.status === "PENDING" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => reviewMutation.mutate({ policyId: row.policy_id, id: row.id, decision: "APPROVED" })}
                        className="px-2.5 py-1 text-xs font-bold bg-[#047857] text-white rounded-sm"
                      >
                        Approve &amp; Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewMutation.mutate({ policyId: row.policy_id, id: row.id, decision: "REJECTED" })}
                        className="px-2.5 py-1 text-xs font-bold border border-red-300 text-red-700 rounded-sm"
                      >
                        Reject
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-[#64748B]">{formatDate(row.created_at)}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
