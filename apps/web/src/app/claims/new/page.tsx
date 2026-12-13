"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../../lib/api";
import type { Policy } from "../../../lib/types";

export default function NewClaimPage() {
  const router = useRouter();
  const { data: policiesResp } = useQuery({
    queryKey: ["policies", "for-claim"],
    queryFn: () => apiFetch<{ data: Policy[] }>("/policies"),
  });

  const policies = policiesResp?.data || [];
  const [policyId, setPolicyId] = useState("");
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [incidentType, setIncidentType] = useState("");
  const [incidentLocation, setIncidentLocation] = useState("");
  const [claimedAmount, setClaimedAmount] = useState("");
  const [description, setDescription] = useState("");
  const [idempotencyKey] = useState(() => `fnol-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (policies.length > 0 && !policyId) {
      const firstActive = policies.find((p) => p.status === "ACTIVE") || policies[0];
      setPolicyId(firstActive.id);
    }
  }, [policies, policyId]);

  const selectedPolicy = policies.find((p) => p.id === policyId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ data: { id: string } }>("/claims", {
        method: "POST",
        body: JSON.stringify({
          policyId,
          incidentDate,
          incidentType,
          incidentLocation,
          description,
          claimedAmount: Number(claimedAmount),
          idempotencyKey,
        }),
      });
      router.push(`/claims/${res.data.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit claim.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Submit Claim (First Notice of Loss)"
      subtitle="Server-verified against policy effective dates, waiting periods, exclusions, and duplicate fingerprints"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white border border-[#E4E2DC] p-6 rounded-sm space-y-5"
        >
          {error && (
            <div role="alert" className="border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800 rounded-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
              Select Covered Policy
            </label>
            <select
              value={policyId}
              onChange={(e) => setPolicyId(e.target.value)}
              required
              className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-semibold rounded-sm"
            >
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.policy_number} — {p.product_name} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Date of Loss / Incident
              </label>
              <input
                type="date"
                required
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num rounded-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Claimed Amount (₹)
              </label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={claimedAmount}
                onChange={(e) => setClaimedAmount(e.target.value)}
                placeholder="4500.00"
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num rounded-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Incident Type
              </label>
              <input
                type="text"
                required
                value={incidentType}
                onChange={(e) => setIncidentType(e.target.value)}
                placeholder="e.g., Rear-End Collision, Water Pipe Burst"
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Incident Location
              </label>
              <input
                type="text"
                required
                value={incidentLocation}
                onChange={(e) => setIncidentLocation(e.target.value)}
                placeholder="City, State / Area (e.g., Bandra West, Mumbai)"
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
              Detailed Loss Description
            </label>
            <textarea
              rows={4}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe how the loss occurred, involved parties, and estimated damages..."
              className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="font-mono-num text-[11px] text-[#64748B]">
              Idempotency Key: {idempotencyKey}
            </span>
            <button
              type="submit"
              disabled={submitting || !policyId}
              className="bg-[#C84B13] hover:bg-[#A83C0D] disabled:opacity-50 px-6 py-3 text-sm font-bold text-white rounded-sm"
            >
              {submitting ? "Validating & Filing..." : "Submit Claim FNOL"}
            </button>
          </div>
        </form>

        {/* Policy Reference Sidebar */}
        <div className="lg:col-span-4 bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-4">
          <div className="flex items-center gap-2 text-[#0F1419]">
            <ShieldAlert className="h-4 w-4 text-[#C84B13]" />
            <h2 className="text-sm font-bold uppercase tracking-wider">Eligibility Guardrails</h2>
          </div>

          {selectedPolicy ? (
            <div className="space-y-3 text-xs">
              <div className="bg-[#F7F6F2] border border-[#E4E2DC] p-3.5 rounded-sm space-y-1.5">
                <p><strong>Policy:</strong> <span className="font-mono-num">{selectedPolicy.policy_number}</span></p>
                <p><strong>Status:</strong> {selectedPolicy.status}</p>
                <p><strong>Valid Window:</strong> <span className="font-mono-num">{formatDate(selectedPolicy.effective_date)} to {formatDate(selectedPolicy.expiry_date)}</span></p>
                <p><strong>Coverage Ceiling:</strong> <span className="font-mono-num">{formatCurrency(selectedPolicy.coverage_amount)}</span></p>
                <p><strong>Deductible:</strong> <span className="font-mono-num">{formatCurrency(selectedPolicy.deductible_amount)}</span></p>
              </div>
              <div>
                <p className="font-bold uppercase text-[#64748B] mb-1.5">Policy Exclusions</p>
                <ul className="space-y-1 text-[#475569]">
                  {(selectedPolicy.exclusions || []).map((ex) => (
                    <li key={ex} className="capitalize">• {ex}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">Select a policy to inspect coverage rules.</p>
          )}
        </div>
      </div>
    </AppShell>
  );
}
