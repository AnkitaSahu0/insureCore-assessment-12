"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { Claim } from "../../lib/types";

interface SettlementRow {
  id: string;
  claim_id: string;
  claim_number: string;
  policy_number: string;
  claimant_name: string;
  authorized_by_name: string;
  gross_approved_amount: string;
  deductible_subtracted: string;
  net_payout_amount: string;
  payment_method: string;
  provider_reference: string;
  status: string;
  paid_at: string;
}

export default function SettlementsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);

  const settlementsQuery = useQuery({
    queryKey: ["settlements"],
    queryFn: () => apiFetch<{ data: SettlementRow[] }>("/claims/settlements/all"),
  });

  const approvedQuery = useQuery({
    queryKey: ["claims", "APPROVED"],
    queryFn: () => apiFetch<{ data: Claim[] }>("/claims?status=APPROVED"),
  });

  const settleMutation = useMutation({
    mutationFn: (claimId: string) =>
      apiFetch(`/claims/${claimId}/settle`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: `settle-${claimId}`, paymentMethod: "ACH_SANDBOX" }),
      }),
    onSuccess: () => {
      setFeedback("Claim settlement disbursed and locked.");
      qc.invalidateQueries({ queryKey: ["settlements"] });
      qc.invalidateQueries({ queryKey: ["claims"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Settlement failed."),
  });

  const isFinance = user && ["FINANCE_OFFICER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title="Settlement & Payout Ledger"
      subtitle="Single-payout locked disbursements with duplicate protection and bank transfer references"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      {/* Approved claims ready for disbursement */}
      {isFinance && (approvedQuery.data?.data.length || 0) > 0 && (
        <div className="mb-8 bg-[#0C1118] text-white p-5 rounded-sm border border-white/10">
          <h2 className="text-xs font-bold uppercase tracking-widest text-amber-300 mb-3">
            Approved Claims Ready for Disbursement ({approvedQuery.data?.data.length})
          </h2>
          <div className="space-y-2.5">
            {approvedQuery.data?.data.map((c) => (
              <div
                key={c.id}
                className="bg-white/5 border border-white/10 px-4 py-3 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs">
                  <span className="font-mono-num font-bold text-white">{c.claim_number}</span>
                  <span className="ml-2 text-slate-300">{c.claimant_name} • {c.incident_type}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-sm font-bold text-emerald-400">
                    {formatCurrency(c.approved_amount)}
                  </span>
                  <button
                    type="button"
                    disabled={settleMutation.isPending}
                    onClick={() => settleMutation.mutate(c.id)}
                    className="bg-[#C84B13] hover:bg-[#A83C0D] px-3.5 py-1.5 text-xs font-bold text-white rounded-sm"
                  >
                    Disburse Payout
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed Settlements */}
      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Claim #</th>
              <th className="py-3 px-4">Claimant</th>
              <th className="py-3 px-4">Gross / Deductible</th>
              <th className="py-3 px-4">Net Payout</th>
              <th className="py-3 px-4">Provider Ref</th>
              <th className="py-3 px-4">Authorized By</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-sm">
            {settlementsQuery.isLoading && (
              <tr><td colSpan={7} className="p-6 text-center text-[#64748B]">Loading settlement ledger...</td></tr>
            )}
            {settlementsQuery.data?.data.map((s) => (
              <tr key={s.id}>
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold">
                  <Link href={`/claims/${s.claim_id}`} className="text-[#C84B13] hover:underline">
                    {s.claim_number}
                  </Link>
                  <div className="text-[11px] font-normal text-[#64748B]">{s.policy_number}</div>
                </td>
                <td className="py-3.5 px-4 text-xs">{s.claimant_name}</td>
                <td className="py-3.5 px-4 font-mono-num text-xs text-[#475569]">
                  {formatCurrency(s.gross_approved_amount)} − {formatCurrency(s.deductible_subtracted)}
                </td>
                <td className="py-3.5 px-4 font-mono-num text-sm font-bold text-[#047857]">
                  {formatCurrency(s.net_payout_amount)}
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs">
                  <div>{s.provider_reference}</div>
                  <div className="text-[11px] text-[#64748B]">{s.payment_method}</div>
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <div>{s.authorized_by_name}</div>
                  <div className="text-[11px] text-[#64748B]">{formatDate(s.paid_at)}</div>
                </td>
                <td className="py-3.5 px-4"><StatusBadge status={s.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
