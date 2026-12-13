"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, formatCurrency, formatDate } from "../../lib/api";
import type { Policy } from "../../lib/types";

export default function PoliciesPage() {
  const [status, setStatus] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["policies", status],
    queryFn: () =>
      apiFetch<{ data: Policy[] }>(`/policies${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  });

  return (
    <AppShell
      title="Policies Directory"
      subtitle="Active, pending, and expired policy schedules with coverage limits and deductibles"
      actions={
        <Link
          href="/quotes/new"
          className="bg-[#C84B13] hover:bg-[#A83C0D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white rounded-sm"
        >
          Issue via New Quote
        </Link>
      }
    >
      <div className="flex flex-wrap gap-2 mb-5">
        {["", "ACTIVE", "EXPIRED", "CANCELLED"].map((s) => (
          <button
            key={s || "ALL"}
            type="button"
            onClick={() => setStatus(s)}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm border ${
              status === s
                ? "bg-[#0C1118] text-white border-[#0C1118]"
                : "bg-white text-[#475569] border-[#E4E2DC]"
            }`}
          >
            {s || "All Policies"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {isLoading && (
          <p className="text-sm text-[#64748B]">Loading policies...</p>
        )}
        {data?.data.map((pol) => (
          <Link
            key={pol.id}
            href={`/policies/${pol.id}`}
            className="bg-white border border-[#E4E2DC] hover:border-[#0F1419] p-5 rounded-sm transition-colors flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="font-mono-num text-xs font-bold text-[#0F1419]">
                  {pol.policy_number}
                </span>
                <StatusBadge status={pol.status} />
              </div>
              <h2 className="text-base font-bold text-[#0F1419]">{pol.product_name}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Holder: {pol.policyholder_name} ({pol.policyholder_email})
              </p>

              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#E4E2DC] text-xs">
                <div>
                  <span className="text-[#64748B] block">Coverage Limit</span>
                  <span className="font-mono-num font-bold text-[#0F1419]">
                    {formatCurrency(pol.coverage_amount)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Annual Premium</span>
                  <span className="font-mono-num font-bold text-[#047857]">
                    {formatCurrency(pol.annual_premium)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Effective</span>
                  <span className="font-mono-num text-[#0F1419]">{formatDate(pol.effective_date)}</span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Expires</span>
                  <span className="font-mono-num text-[#0F1419]">{formatDate(pol.expiry_date)}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E4E2DC] flex items-center justify-between text-xs font-bold text-[#C84B13]">
              <span>Manage Policy, Endorsements &amp; Renewals</span>
              <span>→</span>
            </div>
          </Link>
        ))}
      </div>
    </AppShell>
  );
}
