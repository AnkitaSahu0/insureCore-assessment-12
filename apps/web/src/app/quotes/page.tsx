"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError, formatCurrency, formatDate } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { Quote } from "../../lib/types";

export default function QuotesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["quotes", statusFilter],
    queryFn: () =>
      apiFetch<{ data: Quote[] }>(
        `/quotes${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ""}`
      ),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "DECLINED" }) =>
      apiFetch(`/quotes/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, notes: `Reviewed by ${user?.role}` }),
      }),
    onSuccess: () => {
      setFeedback("Quote underwriting decision recorded.");
      qc.invalidateQueries({ queryKey: ["quotes"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Review failed."),
  });

  const bindMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ data: { id: string; policy_number: string } }>(`/quotes/${id}/bind`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (res) => {
      setFeedback(`Policy ${res.data.policy_number} bound and activated.`);
      qc.invalidateQueries({ queryKey: ["quotes"] });
      qc.invalidateQueries({ queryKey: ["policies"] });
    },
    onError: (err) => setFeedback(err instanceof ApiError ? err.message : "Bind failed."),
  });

  const canUnderwrite = user && ["UNDERWRITER", "ADMINISTRATOR"].includes(user.role);

  return (
    <AppShell
      title="Quotes Pipeline"
      subtitle="Versioned quote ratings, underwriting referrals, and policy binding"
      actions={
        <Link
          href="/quotes/new"
          className="bg-[#C84B13] hover:bg-[#A83C0D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
        >
          Create New Quote
        </Link>
      }
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold text-[#0F1419] rounded-sm">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-5">
        {["", "QUOTED", "UNDERWRITING_REVIEW", "APPROVED", "BOUND", "DECLINED"].map((st) => (
          <button
            key={st || "ALL"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm border ${
              statusFilter === st
                ? "bg-[#0C1118] text-white border-[#0C1118]"
                : "bg-white text-[#475569] border-[#E4E2DC]"
            }`}
          >
            {st ? st.replace(/_/g, " ") : "All Quotes"}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Quote #</th>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-4">Policyholder</th>
              <th className="py-3 px-4">Coverage / Ded</th>
              <th className="py-3 px-4">Annual Premium</th>
              <th className="py-3 px-4">Risk</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-sm">
            {isLoading && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-[#64748B]">
                  Loading quotes...
                </td>
              </tr>
            )}
            {data?.data.map((q) => (
              <tr key={q.id} className="hover:bg-[#F7F6F2]/60">
                <td className="py-3.5 px-4 font-mono-num text-xs font-bold text-[#0F1419]">
                  {q.quote_number}
                  <div className="text-[11px] font-normal text-[#64748B]">
                    Exp {formatDate(q.valid_until)}
                  </div>
                </td>
                <td className="py-3.5 px-4">
                  <div className="font-semibold text-[#0F1419]">{q.product_name}</div>
                  <div className="font-mono-num text-[11px] text-[#64748B]">Rule {q.rule_version}</div>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#475569]">
                  <div className="font-semibold text-[#0F1419]">{q.policyholder_name}</div>
                  <div>{q.policyholder_email}</div>
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs">
                  <div className="font-bold">{formatCurrency(q.coverage_amount)}</div>
                  <div className="text-[#64748B]">Ded: {formatCurrency(q.deductible_amount)}</div>
                </td>
                <td className="py-3.5 px-4 font-mono-num font-bold text-[#0F1419]">
                  {formatCurrency(q.calculated_premium)}
                </td>
                <td className="py-3.5 px-4">
                  <StatusBadge status={q.risk_band} />
                </td>
                <td className="py-3.5 px-4">
                  <StatusBadge status={q.status} />
                </td>
                <td className="py-3.5 px-4 text-right space-x-2">
                  {canUnderwrite && ["QUOTED", "UNDERWRITING_REVIEW"].includes(q.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => reviewMutation.mutate({ id: q.id, decision: "APPROVED" })}
                        className="px-2.5 py-1 text-xs font-bold bg-emerald-700 text-white rounded-sm hover:bg-emerald-800"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewMutation.mutate({ id: q.id, decision: "DECLINED" })}
                        className="px-2.5 py-1 text-xs font-bold border border-red-300 text-red-700 rounded-sm hover:bg-red-50"
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {["QUOTED", "APPROVED"].includes(q.status) && (
                    <button
                      type="button"
                      onClick={() => bindMutation.mutate(q.id)}
                      className="px-3 py-1 text-xs font-bold bg-[#C84B13] text-white rounded-sm hover:bg-[#A83C0D]"
                    >
                      Bind Policy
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
