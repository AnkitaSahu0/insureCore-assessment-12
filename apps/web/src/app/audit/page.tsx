"use client";

import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { apiFetch, formatDate } from "../../lib/api";
import type { AuditEntry } from "../../lib/types";

export default function AuditPage() {
  const [entityType, setEntityType] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["audit", entityType],
    queryFn: () =>
      apiFetch<{ data: AuditEntry[] }>(
        `/audit${entityType ? `?entityType=${encodeURIComponent(entityType)}` : ""}`
      ),
  });

  return (
    <AppShell
      title="Immutable Audit Trail"
      subtitle="Append-only tamper-evident ledger tracking all underwriting, claims, and payout actions"
    >
      <div className="flex flex-wrap gap-2 mb-5">
        {["", "USER", "QUOTE", "POLICY", "ENDORSEMENT", "CLAIM", "SETTLEMENT", "DOCUMENT", "SYSTEM"].map((et) => (
          <button
            key={et || "ALL"}
            type="button"
            onClick={() => setEntityType(et)}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm border ${
              entityType === et
                ? "bg-[#0C1118] text-white border-[#0C1118]"
                : "bg-white text-[#475569] border-[#E4E2DC]"
            }`}
          >
            {et || "All Entities"}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Entity</th>
              <th className="py-3 px-4">Actor &amp; Role</th>
              <th className="py-3 px-4">Request ID</th>
              <th className="py-3 px-4">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-xs">
            {isLoading && (
              <tr><td colSpan={6} className="p-6 text-center text-[#64748B]">Loading audit logs...</td></tr>
            )}
            {data?.data.map((entry) => (
              <tr key={entry.id} className="hover:bg-[#F7F6F2]/60">
                <td className="py-3 px-4 font-mono-num font-bold">#{entry.id}</td>
                <td className="py-3 px-4 font-mono-num font-bold text-[#C84B13]">{entry.action}</td>
                <td className="py-3 px-4 font-mono-num">
                  {entry.entity_type} <span className="text-[#64748B]">{entry.entity_id.slice(0, 12)}…</span>
                </td>
                <td className="py-3 px-4">
                  <span className="font-semibold text-[#0F1419]">{entry.actor_email || "System"}</span>
                  <span className="ml-1.5 text-[10px] uppercase bg-slate-100 px-1.5 py-0.5 rounded-sm">
                    {entry.actor_role}
                  </span>
                </td>
                <td className="py-3 px-4 font-mono-num text-[#64748B]">{entry.request_id.slice(0, 16)}</td>
                <td className="py-3 px-4 font-mono-num text-[#64748B]">{formatDate(entry.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
