"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

interface AppealRow {
  id: string;
  claim_id: string;
  claim_number: string;
  claim_status: string;
  claimed_amount: string;
  submitted_by_name: string;
  appeal_reason: string;
  status: string;
  resolution_notes: string | null;
  created_at: string;
}

export default function AppealsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [notes, setNotes] = useState("Reviewed supplementary evidence and policy schedule.");

  const { data, isLoading } = useQuery({
    queryKey: ["appeals"],
    queryFn: () => apiFetch<{ data: AppealRow[] }>("/claims/appeals/all"),
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      claimId,
      appealId,
      outcome,
    }: {
      claimId: string;
      appealId: string;
      outcome: "UPHELD" | "OVERTURNED_APPROVED";
    }) =>
      apiFetch(`/claims/${claimId}/appeals/${appealId}/resolve`, {
        method: "POST",
        body: JSON.stringify({ outcome, resolutionNotes: notes }),
      }),
    onSuccess: () => {
      setFeedback("Appeal resolution recorded.");
      qc.invalidateQueries({ queryKey: ["appeals"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Resolution failed."),
  });

  const canResolve = user && ["UNDERWRITER", "CLAIMS_OFFICER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title="Claim Appeals & Dispute Resolution"
      subtitle="Formal reconsideration queue for rejected or disputed claims"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      {canResolve && (
        <div className="mb-5 bg-white border border-[#E4E2DC] p-4 rounded-sm">
          <label className="block text-xs font-bold uppercase text-[#64748B] mb-1">
            Default Appeal Resolution Rationale
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
          />
        </div>
      )}

      <div className="space-y-4">
        {isLoading && <p className="text-sm text-[#64748B]">Loading appeals...</p>}
        {!isLoading && (data?.data.length || 0) === 0 && (
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm text-sm text-[#64748B]">
            No claim appeals submitted. Rejected claims can be appealed directly from their claim detail page.
          </div>
        )}
        {data?.data.map((ap) => (
          <div key={ap.id} className="bg-white border border-[#E4E2DC] p-5 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Link href={`/claims/${ap.claim_id}`} className="font-mono-num text-xs font-bold text-[#C84B13] hover:underline">
                  {ap.claim_number}
                </Link>
                <StatusBadge status={ap.status} />
                <span className="font-mono-num text-xs text-[#64748B]">
                  Claimed {formatCurrency(ap.claimed_amount)}
                </span>
              </div>
              <p className="text-sm font-semibold text-[#0F1419]">{ap.appeal_reason}</p>
              <p className="text-xs text-[#64748B]">
                Submitted by {ap.submitted_by_name} on {formatDate(ap.created_at)}
              </p>
              {ap.resolution_notes && (
                <p className="text-xs font-semibold text-[#047857]">Outcome: {ap.resolution_notes}</p>
              )}
            </div>

            {canResolve && ["OPEN", "UNDER_REVIEW"].includes(ap.status) && (
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    resolveMutation.mutate({ claimId: ap.claim_id, appealId: ap.id, outcome: "OVERTURNED_APPROVED" })
                  }
                  className="bg-[#047857] text-white px-3 py-1.5 text-xs font-bold rounded-sm"
                >
                  Overturn &amp; Approve
                </button>
                <button
                  type="button"
                  onClick={() =>
                    resolveMutation.mutate({ claimId: ap.claim_id, appealId: ap.id, outcome: "UPHELD" })
                  }
                  className="border border-red-300 text-red-700 px-3 py-1.5 text-xs font-bold rounded-sm"
                >
                  Uphold Rejection
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  );
}
