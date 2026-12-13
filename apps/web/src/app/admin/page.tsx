"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck, Terminal } from "lucide-react";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError } from "../../lib/api";

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  kyc_status: string;
  is_active: boolean;
}

interface BackgroundJob {
  id: string;
  job_type: string;
  idempotency_key: string;
  status: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
}

export default function AdminPage() {
  const qc = useQueryClient();
  const [incidentOutput, setIncidentOutput] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiFetch<{ data: AdminUser[] }>("/admin/users"),
  });

  const jobsQuery = useQuery({
    queryKey: ["admin-jobs"],
    queryFn: () => apiFetch<{ data: BackgroundJob[] }>("/admin/jobs"),
  });

  const statusQuery = useQuery({
    queryKey: ["admin-system-status"],
    queryFn: () =>
      apiFetch<{
        data: {
          dbOk: boolean;
          analyticsOk: boolean;
          counts: Record<string, string>;
          metrics: { uptimeSeconds: number; totalRequests: number; totalErrors: number };
        };
      }>("/admin/system-status"),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiFetch(`/admin/users/${id}/role`, { method: "PATCH", body: JSON.stringify({ role }) }),
    onSuccess: () => {
      setFeedback("User role updated.");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Failed to update role."),
  });

  const retryJobMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/admin/jobs/${id}/retry`, { method: "POST" }),
    onSuccess: () => {
      setFeedback("Background task re-executed.");
      qc.invalidateQueries({ queryKey: ["admin-jobs"] });
    },
  });

  const incidentMutation = useMutation({
    mutationFn: (scenario: string) =>
      apiFetch<{ data: Record<string, unknown> }>("/admin/incidents/simulate", {
        method: "POST",
        body: JSON.stringify({ scenario }),
      }),
    onSuccess: (res) => setIncidentOutput(JSON.stringify(res.data, null, 2)),
  });

  const sys = statusQuery.data?.data;

  return (
    <AppShell
      title="Administration, Operations & Guardrails"
      subtitle="User role governance, background task recovery, operational health, and compliance checks"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      {/* Health Telemetry */}
      {sys && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="bg-white border border-[#E4E2DC] p-4 rounded-sm">
            <span className="text-[11px] font-bold uppercase text-[#64748B]">Policy Ledger</span>
            <p className="mt-1 font-mono-num text-sm font-bold text-[#047857]">
              {sys.dbOk ? "OPERATIONAL" : "DEGRADED"}
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] p-4 rounded-sm">
            <span className="text-[11px] font-bold uppercase text-[#64748B]">Rating &amp; Analytics</span>
            <p className="mt-1 font-mono-num text-sm font-bold">
              {sys.analyticsOk ? "ONLINE" : "STANDBY MODE"}
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] p-4 rounded-sm">
            <span className="text-[11px] font-bold uppercase text-[#64748B]">Active Records</span>
            <p className="mt-1 font-mono-num text-sm font-bold">
              {sys.counts?.policies ?? 0} Policies / {sys.counts?.claims ?? 0} Claims
            </p>
          </div>
          <div className="bg-white border border-[#E4E2DC] p-4 rounded-sm">
            <span className="text-[11px] font-bold uppercase text-[#64748B]">Transactions / Errors</span>
            <p className="mt-1 font-mono-num text-sm font-bold">
              {sys.metrics.totalRequests} / {sys.metrics.totalErrors}
            </p>
          </div>
        </div>
      )}

      {/* Guardrail Verification Probes */}
      <div className="bg-[#0C1118] text-white p-6 rounded-sm mb-6 border border-white/10">
        <div className="flex items-center gap-2 text-amber-300 mb-3">
          <Terminal className="h-4 w-4 text-[#C84B13]" />
          <h2 className="text-sm font-bold uppercase tracking-wider">
            Compliance &amp; Guardrail Verification
          </h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {[
            { id: "DUPLICATE_SETTLEMENT_GUARD", label: "Verify Duplicate Settlement Lock" },
            { id: "EXPIRED_POLICY_CLAIM_GUARD", label: "Verify Expired Policy Claim Guard" },
            { id: "AUDIT_IMMUTABILITY_GUARD", label: "Verify Audit Ledger Immutability" },
          ].map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => incidentMutation.mutate(sc.id)}
              className="bg-white/10 hover:bg-[#C84B13] px-3.5 py-2 text-xs font-bold rounded-sm transition-colors"
            >
              {sc.label}
            </button>
          ))}
        </div>
        {incidentOutput && (
          <pre className="mt-4 bg-black/50 border border-white/10 p-3.5 text-xs font-mono-num text-emerald-300 overflow-x-auto rounded-sm">
            {incidentOutput}
          </pre>
        )}
      </div>

      {/* Users & Roles */}
      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto mb-6">
        <div className="px-5 py-3.5 border-b border-[#E4E2DC] flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#047857]" />
          <h2 className="text-sm font-bold uppercase tracking-wider">Staff &amp; Policyholder Roles</h2>
        </div>
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase text-[#64748B]">
              <th className="py-2.5 px-4">User</th>
              <th className="py-2.5 px-4">Email</th>
              <th className="py-2.5 px-4">CKYC</th>
              <th className="py-2.5 px-4">Role Assignment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-xs">
            {usersQuery.data?.data.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-4 font-semibold text-[#0F1419]">{u.full_name}</td>
                <td className="py-3 px-4 font-mono-num text-[#475569]">{u.email}</td>
                <td className="py-3 px-4"><StatusBadge status={u.kyc_status} /></td>
                <td className="py-3 px-4">
                  <select
                    value={u.role}
                    onChange={(e) => roleMutation.mutate({ id: u.id, role: e.target.value })}
                    className="border border-[#E4E2DC] bg-[#F7F6F2] px-2.5 py-1.5 text-xs font-semibold rounded-sm"
                  >
                    {[
                      "POLICYHOLDER",
                      "INSURANCE_AGENT",
                      "UNDERWRITER",
                      "CLAIMS_OFFICER",
                      "FINANCE_OFFICER",
                      "ADMINISTRATOR",
                    ].map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Background Tasks */}
      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#E4E2DC]">
          <h2 className="text-sm font-bold uppercase tracking-wider">Document &amp; Notification Task Queue</h2>
        </div>
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase text-[#64748B]">
              <th className="py-2.5 px-4">Task Type</th>
              <th className="py-2.5 px-4">Reference Key</th>
              <th className="py-2.5 px-4">Attempts</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Recovery</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-xs">
            {jobsQuery.data?.data.map((j) => (
              <tr key={j.id}>
                <td className="py-3 px-4 font-mono-num font-bold">{j.job_type}</td>
                <td className="py-3 px-4 font-mono-num text-[#64748B]">{j.idempotency_key}</td>
                <td className="py-3 px-4 font-mono-num">{j.attempts}</td>
                <td className="py-3 px-4"><StatusBadge status={j.status} /></td>
                <td className="py-3 px-4 text-right">
                  {["FAILED", "DEAD_LETTER"].includes(j.status) && (
                    <button
                      type="button"
                      onClick={() => retryJobMutation.mutate(j.id)}
                      className="inline-flex items-center gap-1 bg-[#C84B13] text-white px-2.5 py-1 rounded-sm font-bold"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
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
