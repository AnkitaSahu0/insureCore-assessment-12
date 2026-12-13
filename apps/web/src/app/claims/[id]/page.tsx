"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileUp, Gavel, Wallet } from "lucide-react";
import { useParams } from "next/navigation";
import React, { useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { StatusBadge } from "../../../components/StatusBadge";
import { API_BASE_URL, apiFetch, ApiError, formatCurrency, formatDate } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import type { Claim, ClaimDocument } from "../../../lib/types";

interface ClaimDetail extends Claim {
  policy_number: string;
  coverage_amount: string;
  deductible_amount: string;
  effective_date: string;
  expiry_date: string;
  exclusions: string[];
  required_evidence: string[];
  claimant_name: string;
  claimant_email: string;
  documents: ClaimDocument[];
  assessments: {
    id: string;
    assessor_name: string;
    decision: string;
    recommended_payout: string | null;
    rationale: string;
    created_at: string;
  }[];
  appeals: {
    id: string;
    submitted_by_name: string;
    appeal_reason: string;
    status: string;
    resolution_notes: string | null;
    revised_payout: string | null;
    created_at: string;
  }[];
  settlement: {
    id: string;
    net_payout_amount: string;
    provider_reference: string;
    payment_method: string;
    status: string;
    paid_at: string;
  } | null;
}

export default function ClaimDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const qc = useQueryClient();

  const [feedback, setFeedback] = useState<string | null>(null);
  const [docType, setDocType] = useState("PHOTO_EVIDENCE");
  const [file, setFile] = useState<File | null>(null);

  const [compNotes, setCompNotes] = useState("All mandatory loss evidence verified.");
  const [assessAmount, setAssessAmount] = useState("");
  const [assessRationale, setAssessRationale] = useState("");
  const [appealReason, setAppealReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["claim", id],
    queryFn: () => apiFetch<{ data: ClaimDetail }>(`/claims/${id}`),
  });

  const claim = data?.data;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["claim", id] });
    qc.invalidateQueries({ queryKey: ["claims"] });
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a file first.");
      const fd = new FormData();
      fd.append("claimId", id);
      fd.append("documentType", docType);
      fd.append("file", file);
      return apiFetch("/documents", { method: "POST", body: fd });
    },
    onSuccess: () => {
      setFile(null);
      setFeedback("Evidence uploaded and queued for background verification.");
      refresh();
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Upload failed."),
  });

  const completenessMutation = useMutation({
    mutationFn: (passed: boolean) =>
      apiFetch(`/claims/${id}/completeness`, {
        method: "POST",
        body: JSON.stringify({ passed, notes: compNotes }),
      }),
    onSuccess: () => {
      setFeedback("Completeness check recorded.");
      refresh();
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Completeness check failed."),
  });

  const assessMutation = useMutation({
    mutationFn: (decision: "APPROVE" | "REJECT") =>
      apiFetch(`/claims/${id}/assess`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          approvedAmount: decision === "APPROVE" && assessAmount ? Number(assessAmount) : undefined,
          rationale: assessRationale,
          expectedVersion: claim?.version,
        }),
      }),
    onSuccess: () => {
      setAssessRationale("");
      setFeedback("Claim assessment decision recorded.");
      refresh();
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Assessment failed."),
  });

  const appealMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/claims/${id}/appeals`, {
        method: "POST",
        body: JSON.stringify({ appealReason }),
      }),
    onSuccess: () => {
      setAppealReason("");
      setFeedback("Appeal filed for senior review.");
      refresh();
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Appeal failed."),
  });

  const settleMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/claims/${id}/settle`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: `settle-${id}`,
          paymentMethod: "ACH_SANDBOX",
        }),
      }),
    onSuccess: () => {
      setFeedback("Settlement disbursed and locked against duplicate payouts.");
      refresh();
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Settlement failed."),
  });

  const handleDownload = async (docId: string) => {
    try {
      const res = await apiFetch<{ downloadUrl: string }>(`/documents/${docId}/signed-url`, {
        method: "POST",
      });
      const origin = API_BASE_URL.replace(/\/api\/v1$/, "");
      window.open(`${origin}${res.downloadUrl}`, "_blank", "noopener,noreferrer");
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : "Unable to generate signed link.");
    }
  };

  const isOfficer = user && ["CLAIMS_OFFICER", "UNDERWRITER", "ADMINISTRATOR"].includes(user.role);
  const isFinance = user && ["FINANCE_OFFICER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title={claim ? `Claim ${claim.claim_number}` : "Claim Case Workspace"}
      subtitle={claim ? `${claim.incident_type} • Policy ${claim.policy_number}` : "Loading claim case..."}
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold text-[#0F1419] rounded-sm">
          {feedback}
        </div>
      )}

      {isLoading || !claim ? (
        <p className="text-sm text-[#64748B]">Loading claim dossier...</p>
      ) : (
        <div className="space-y-6">
          {/* Header Metric Strip */}
          <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Workflow State</span>
              <div className="mt-1"><StatusBadge status={claim.status} /></div>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Claimed Amount</span>
              <p className="mt-1 font-mono-num text-base font-bold">{formatCurrency(claim.claimed_amount)}</p>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Deductible</span>
              <p className="mt-1 font-mono-num text-base font-bold">{formatCurrency(claim.deductible_applied)}</p>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Approved Payout</span>
              <p className="mt-1 font-mono-num text-base font-bold text-[#047857]">
                {claim.approved_amount !== null ? formatCurrency(claim.approved_amount) : "Pending"}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Advisory Anomaly</span>
              <p className="mt-1 font-mono-num text-base font-bold">{claim.anomaly_score} / 100</p>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Optimistic Lock</span>
              <p className="mt-1 font-mono-num text-base font-bold">v{claim.version}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Loss details + Documents + Assessments */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                  Loss Description &amp; Claimant
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed">{claim.description}</p>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E4E2DC] text-xs text-[#64748B]">
                  <div><strong>Claimant:</strong> {claim.claimant_name}</div>
                  <div><strong>Incident Date:</strong> <span className="font-mono-num">{formatDate(claim.incident_date)}</span></div>
                  <div><strong>Location:</strong> {claim.incident_location}</div>
                  <div><strong>Policy Window:</strong> <span className="font-mono-num">{formatDate(claim.effective_date)} → {formatDate(claim.expiry_date)}</span></div>
                </div>
              </div>

              {/* Evidence Upload & List */}
              <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-4">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                  Supporting Evidence ({claim.documents.length})
                </h2>

                <div className="flex flex-col sm:flex-row gap-2.5 bg-[#F7F6F2] border border-[#E4E2DC] p-3.5 rounded-sm">
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="border border-[#E4E2DC] bg-white px-2.5 py-2 text-xs font-semibold rounded-sm"
                  >
                    <option value="POLICE_REPORT">Police Report</option>
                    <option value="REPAIR_ESTIMATE">Repair Estimate</option>
                    <option value="MEDICAL_BILL">Medical Bill</option>
                    <option value="PHOTO_EVIDENCE">Photo Evidence</option>
                    <option value="ID_PROOF">ID Proof</option>
                    <option value="APPEAL_BRIEF">Appeal Brief</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <input
                    type="file"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="text-xs flex-1 file:mr-2 file:py-1.5 file:px-3 file:border-0 file:bg-[#0C1118] file:text-white file:text-xs file:font-semibold"
                  />
                  <button
                    type="button"
                    disabled={!file || uploadMutation.isPending}
                    onClick={() => uploadMutation.mutate()}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#C84B13] disabled:opacity-50 text-white px-3.5 py-2 text-xs font-bold rounded-sm"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Upload
                  </button>
                </div>

                <div className="divide-y divide-[#E4E2DC]">
                  {claim.documents.map((d) => (
                    <div key={d.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F1419] truncate">{d.original_filename}</p>
                        <p className="text-[#64748B] font-mono-num text-[11px]">
                          {d.document_type} • {(d.size_bytes / 1024).toFixed(1)} KB • Ref {d.checksum_sha256.slice(0, 12)}…
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={d.scan_status} />
                        <button
                          type="button"
                          onClick={() => handleDownload(d.id)}
                          className="p-1.5 border border-[#E4E2DC] rounded-sm hover:border-[#0F1419]"
                          title="Signed Download"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Assessment History */}
              <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                  Assessment Trail ({claim.assessments.length})
                </h2>
                {claim.assessments.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No officer assessments recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {claim.assessments.map((a) => (
                      <div key={a.id} className="bg-[#F7F6F2] border border-[#E4E2DC] p-3.5 rounded-sm text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-[#0F1419]">{a.decision.replace(/_/g, " ")}</span>
                          <span className="font-mono-num text-[#64748B]">{formatDate(a.created_at)}</span>
                        </div>
                        <p className="text-[#475569]">{a.rationale}</p>
                        <p className="mt-1 text-[11px] text-[#64748B]">Assessor: {a.assessor_name}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Officer Actions, Finance Settlement & Appeals */}
            <div className="lg:col-span-5 space-y-6">
              {isOfficer && ["SUBMITTED", "COMPLETENESS_CHECK"].includes(claim.status) && (
                <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                    1. Completeness Gate
                  </h2>
                  <input
                    type="text"
                    value={compNotes}
                    onChange={(e) => setCompNotes(e.target.value)}
                    className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => completenessMutation.mutate(true)}
                      className="flex-1 bg-[#0C1118] text-white py-2 text-xs font-bold rounded-sm"
                    >
                      Pass Completeness
                    </button>
                    <button
                      type="button"
                      onClick={() => completenessMutation.mutate(false)}
                      className="px-3 border border-[#E4E2DC] text-xs font-bold rounded-sm"
                    >
                      Request Evidence
                    </button>
                  </div>
                </div>
              )}

              {isOfficer && ["SUBMITTED", "COMPLETENESS_CHECK", "UNDER_REVIEW", "APPEALED"].includes(claim.status) && (
                <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
                    2. Claim Adjudication
                  </h2>
                  <input
                    type="number"
                    placeholder={`Net Approved Payout (default max after ₹${claim.deductible_applied} ded.)`}
                    value={assessAmount}
                    onChange={(e) => setAssessAmount(e.target.value)}
                    className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs font-mono-num rounded-sm"
                  />
                  <textarea
                    rows={3}
                    placeholder="Document coverage verification, exclusions check, and decision rationale..."
                    value={assessRationale}
                    onChange={(e) => setAssessRationale(e.target.value)}
                    className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={assessRationale.length < 5 || assessMutation.isPending}
                      onClick={() => assessMutation.mutate("APPROVE")}
                      className="flex-1 bg-[#047857] disabled:opacity-50 text-white py-2.5 text-xs font-bold rounded-sm"
                    >
                      Approve Claim
                    </button>
                    <button
                      type="button"
                      disabled={assessRationale.length < 5 || assessMutation.isPending}
                      onClick={() => assessMutation.mutate("REJECT")}
                      className="flex-1 bg-red-700 disabled:opacity-50 text-white py-2.5 text-xs font-bold rounded-sm"
                    >
                      Reject Claim
                    </button>
                  </div>
                </div>
              )}

              {/* Settlement Panel */}
              <div className="bg-[#0C1118] text-white border border-white/10 p-5 rounded-sm space-y-3">
                <div className="flex items-center gap-2 text-emerald-400">
                  <Wallet className="h-4 w-4" />
                  <h2 className="text-sm font-bold uppercase tracking-wider">Settlement Disbursement</h2>
                </div>
                {claim.settlement ? (
                  <div className="text-xs space-y-1.5 text-slate-300">
                    <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                      <CheckCircle2 className="h-4 w-4" />
                      Paid &amp; Locked (Single-Payout Enforced)
                    </div>
                    <p><strong>Net Payout:</strong> <span className="font-mono-num">{formatCurrency(claim.settlement.net_payout_amount)}</span></p>
                    <p><strong>Reference:</strong> <span className="font-mono-num">{claim.settlement.provider_reference}</span></p>
                    <p><strong>Method:</strong> {claim.settlement.payment_method}</p>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs text-slate-300">
                    <p>
                      {claim.status === "APPROVED"
                        ? `Approved for ${formatCurrency(claim.approved_amount)}. Ready for Finance Officer idempotent disbursement.`
                        : "Settlement becomes available once a Claims Officer approves the claim."}
                    </p>
                    {isFinance && claim.status === "APPROVED" && (
                      <button
                        type="button"
                        disabled={settleMutation.isPending}
                        onClick={() => settleMutation.mutate()}
                        className="w-full bg-[#C84B13] hover:bg-[#A83C0D] py-2.5 text-xs font-bold text-white rounded-sm"
                      >
                        Execute Idempotent Payout ({formatCurrency(claim.approved_amount)})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Appeals Panel */}
              {claim.status === "REJECTED" && (
                <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                  <div className="flex items-center gap-2">
                    <Gavel className="h-4 w-4 text-[#C84B13]" />
                    <h2 className="text-sm font-bold uppercase tracking-wider">File Claim Appeal</h2>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Explain grounds for reconsideration and reference uploaded evidence..."
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                    className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
                  />
                  <button
                    type="button"
                    disabled={appealReason.length < 10 || appealMutation.isPending}
                    onClick={() => appealMutation.mutate()}
                    className="w-full bg-[#0C1118] disabled:opacity-50 text-white py-2 text-xs font-bold rounded-sm"
                  >
                    Submit Formal Appeal
                  </button>
                </div>
              )}

              {claim.appeals.length > 0 && (
                <div className="bg-white border border-[#E4E2DC] p-5 rounded-sm space-y-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider">Appeals History</h2>
                  {claim.appeals.map((ap) => (
                    <div key={ap.id} className="border border-[#E4E2DC] p-3 rounded-sm text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="font-bold">{ap.submitted_by_name}</span>
                        <StatusBadge status={ap.status} />
                      </div>
                      <p className="text-[#475569]">{ap.appeal_reason}</p>
                      {ap.resolution_notes && (
                        <p className="text-[#047857] font-semibold">Resolution: {ap.resolution_notes}</p>
                      )}
                    </div>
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
