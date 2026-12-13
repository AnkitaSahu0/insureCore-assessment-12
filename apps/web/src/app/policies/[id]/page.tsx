"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { StatusBadge } from "../../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import type { Policy } from "../../../lib/types";

interface PolicyDetail extends Policy {
  insuredParties: { id: string; full_name: string; relationship: string; coverage_share_pct: string }[];
  endorsements: { id: string; endorsement_type: string; reason: string; premium_delta: string; status: string; created_at: string }[];
  renewals: { id: string; proposed_effective_date: string; proposed_expiry_date: string; proposed_premium: string; status: string; eligibility_notes: string }[];
  claims: { id: string; claim_number: string; incident_type: string; incident_date: string; claimed_amount: string; status: string }[];
  payments: { id: string; amount: string; provider_reference: string; status: string; created_at: string }[];
}

export default function PolicyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();

  const [endorseReason, setEndorseReason] = useState("");
  const [newCoverage, setNewCoverage] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["policy", id],
    queryFn: () => apiFetch<{ data: PolicyDetail }>(`/policies/${id}`),
  });

  const policy = data?.data;

  const endorseMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/policies/${id}/endorsements`, {
        method: "POST",
        body: JSON.stringify({
          endorsementType: "COVERAGE_CHANGE",
          reason: endorseReason,
          changes: { new_coverage: Number(newCoverage) },
        }),
      }),
    onSuccess: () => {
      setEndorseReason("");
      setNewCoverage("");
      setFeedback("Endorsement request submitted for underwriter review.");
      qc.invalidateQueries({ queryKey: ["policy", id] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Failed to submit endorsement."),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/policies/${id}/pay`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: `prem-${id}-${Date.now()}` }),
      }),
    onSuccess: () => {
      setFeedback("Premium payment receipt recorded on policy ledger.");
      qc.invalidateQueries({ queryKey: ["policy", id] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Payment failed."),
  });

  const offerRenewalMutation = useMutation({
    mutationFn: () => apiFetch(`/policies/${id}/renewals`, { method: "POST" }),
    onSuccess: () => {
      setFeedback("Renewal offer generated using rule v2026.2.0.");
      qc.invalidateQueries({ queryKey: ["policy", id] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Renewal failed."),
  });

  const acceptRenewalMutation = useMutation({
    mutationFn: (renewalId: string) =>
      apiFetch<{ data: { policy_number: string } }>(`/policies/${id}/renewals/${renewalId}/accept`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      setFeedback(`Renewal accepted! New policy ${res.data.policy_number} issued.`);
      qc.invalidateQueries({ queryKey: ["policy", id] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Failed to accept renewal."),
  });

  const canOfferRenewal = user && ["INSURANCE_AGENT", "UNDERWRITER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title={policy ? `Policy ${policy.policy_number}` : "Policy Details"}
      subtitle={policy ? `${policy.product_name} • Rule ${policy.rule_version}` : "Loading policy schedule..."}
      actions={
        policy && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => payMutation.mutate()}
              className="border border-[#E4E2DC] bg-white px-3.5 py-2 text-xs font-bold rounded-sm hover:border-[#0F1419]"
            >
              Record Premium Payment
            </button>
            {canOfferRenewal && (
              <button
                type="button"
                onClick={() => offerRenewalMutation.mutate()}
                className="bg-[#0C1118] text-white px-3.5 py-2 text-xs font-bold rounded-sm hover:bg-[#C84B13]"
              >
                Generate Renewal Offer
              </button>
            )}
            <Link
              href={`/claims/new?policyId=${policy.id}`}
              className="bg-[#C84B13] text-white px-3.5 py-2 text-xs font-bold rounded-sm hover:bg-[#A83C0D]"
            >
              File Claim
            </Link>
          </div>
        )
      }
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold text-[#0F1419] rounded-sm">
          {feedback}
        </div>
      )}

      {isLoading || !policy ? (
        <p className="text-sm text-[#64748B]">Loading policy record...</p>
      ) : (
        <div className="space-y-6">
          {/* Summary Bar */}
          <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Status</p>
              <div className="mt-1"><StatusBadge status={policy.status} /></div>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Coverage Limit</p>
              <p className="mt-1 font-mono-num text-base font-bold">{formatCurrency(policy.coverage_amount)}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Deductible</p>
              <p className="mt-1 font-mono-num text-base font-bold">{formatCurrency(policy.deductible_amount)}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Annual Premium</p>
              <p className="mt-1 font-mono-num text-base font-bold text-[#047857]">{formatCurrency(policy.annual_premium)}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Effective Window</p>
              <p className="mt-1 font-mono-num text-xs font-semibold">
                {formatDate(policy.effective_date)} → {formatDate(policy.expiry_date)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Version Lock</p>
              <p className="mt-1 font-mono-num text-sm font-bold">v{policy.version}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Insured Parties & Exclusions */}
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                Insured Parties &amp; Exclusions
              </h2>
              <div className="divide-y divide-[#E4E2DC]">
                {policy.insuredParties.map((ip) => (
                  <div key={ip.id} className="py-2.5 flex justify-between text-sm">
                    <div>
                      <span className="font-semibold text-[#0F1419]">{ip.full_name}</span>
                      <span className="ml-2 text-xs text-[#64748B]">{ip.relationship}</span>
                    </div>
                    <span className="font-mono-num text-xs font-bold">{ip.coverage_share_pct}%</span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#E4E2DC]">
                <p className="text-xs font-bold uppercase text-[#64748B] mb-2">Active Exclusions</p>
                <div className="flex flex-wrap gap-1.5">
                  {(policy.exclusions || []).map((ex) => (
                    <span
                      key={ex}
                      className="px-2.5 py-1 bg-red-50 border border-red-200 text-red-800 text-xs rounded-sm capitalize"
                    >
                      {ex}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Request Endorsement */}
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419] mb-3">
                Request Mid-Term Endorsement
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <input
                  type="number"
                  placeholder="New Coverage Limit (₹)"
                  value={newCoverage}
                  onChange={(e) => setNewCoverage(e.target.value)}
                  className="border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-sm font-mono-num rounded-sm"
                />
                <input
                  type="text"
                  placeholder="Reason for coverage adjustment"
                  value={endorseReason}
                  onChange={(e) => setEndorseReason(e.target.value)}
                  className="border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-sm rounded-sm"
                />
              </div>
              <button
                type="button"
                disabled={!newCoverage || endorseReason.length < 5 || endorseMutation.isPending}
                onClick={() => endorseMutation.mutate()}
                className="bg-[#0C1118] text-white px-4 py-2 text-xs font-bold rounded-sm disabled:opacity-50"
              >
                Submit Endorsement Request
              </button>

              {policy.endorsements.length > 0 && (
                <div className="mt-4 pt-4 border-t border-[#E4E2DC] space-y-2">
                  {policy.endorsements.map((en) => (
                    <div key={en.id} className="flex items-center justify-between text-xs bg-[#F7F6F2] p-2.5 rounded-sm">
                      <div>
                        <span className="font-semibold">{en.reason}</span>
                        <span className="block text-[#64748B]">Delta: {formatCurrency(en.premium_delta)}</span>
                      </div>
                      <StatusBadge status={en.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Renewals & Claims */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419] mb-3">
                Renewal Offers
              </h2>
              {policy.renewals.length === 0 ? (
                <p className="text-xs text-[#64748B]">No renewal offers generated yet.</p>
              ) : (
                <div className="space-y-3">
                  {policy.renewals.map((r) => (
                    <div key={r.id} className="border border-[#E4E2DC] p-3.5 rounded-sm flex items-center justify-between gap-3">
                      <div className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold">{formatCurrency(r.proposed_premium)}/yr</span>
                          <StatusBadge status={r.status} />
                        </div>
                        <p className="text-[#64748B] mt-1">{r.eligibility_notes}</p>
                      </div>
                      {r.status === "OFFERED" && (
                        <button
                          type="button"
                          onClick={() => acceptRenewalMutation.mutate(r.id)}
                          className="bg-[#047857] text-white px-3 py-1.5 text-xs font-bold rounded-sm shrink-0"
                        >
                          Accept &amp; Bind
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419] mb-3">
                Linked Claims
              </h2>
              {policy.claims.length === 0 ? (
                <p className="text-xs text-[#64748B]">No claims recorded against this policy.</p>
              ) : (
                <div className="divide-y divide-[#E4E2DC]">
                  {policy.claims.map((c) => (
                    <Link
                      key={c.id}
                      href={`/claims/${c.id}`}
                      className="py-2.5 flex items-center justify-between hover:bg-[#F7F6F2] px-2 -mx-2 rounded-sm"
                    >
                      <div className="text-xs">
                        <span className="font-mono-num font-bold text-[#0F1419]">{c.claim_number}</span>
                        <span className="ml-2 text-[#475569]">{c.incident_type}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-bold">{formatCurrency(c.claimed_amount)}</span>
                        <StatusBadge status={c.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
