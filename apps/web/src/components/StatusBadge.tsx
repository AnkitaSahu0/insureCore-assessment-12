import React from "react";

const TONE_MAP: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  SETTLED: "bg-emerald-950 text-emerald-100 border-emerald-800",
  PAID: "bg-emerald-50 text-emerald-800 border-emerald-200",
  VERIFIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  BOUND: "bg-slate-900 text-white border-slate-800",
  ACCEPTED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  APPLIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  OVERTURNED_APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  LOW: "bg-emerald-50 text-emerald-800 border-emerald-200",
  STANDARD: "bg-slate-100 text-slate-800 border-slate-200",
  QUOTED: "bg-slate-100 text-slate-800 border-slate-200",
  OFFERED: "bg-amber-50 text-amber-800 border-amber-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  SUBMITTED: "bg-amber-50 text-amber-800 border-amber-200",
  COMPLETENESS_CHECK: "bg-amber-50 text-amber-800 border-amber-200",
  UNDER_REVIEW: "bg-orange-50 text-orange-800 border-orange-200",
  UNDERWRITING_REVIEW: "bg-orange-50 text-orange-800 border-orange-200",
  ELEVATED: "bg-orange-50 text-orange-800 border-orange-200",
  APPEALED: "bg-orange-100 text-orange-900 border-orange-300",
  HIGH: "bg-red-50 text-red-800 border-red-200",
  REJECTED: "bg-red-50 text-red-800 border-red-200",
  DECLINED: "bg-red-50 text-red-800 border-red-200",
  EXPIRED: "bg-stone-100 text-stone-600 border-stone-300",
  CANCELLED: "bg-stone-100 text-stone-600 border-stone-300",
  CLOSED: "bg-stone-100 text-stone-700 border-stone-300",
  DEAD_LETTER: "bg-red-900 text-red-50 border-red-800",
};

export function StatusBadge({ status }: { status: string }) {
  const cls = TONE_MAP[status] || "bg-stone-100 text-stone-700 border-stone-200";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase border rounded-sm ${cls}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
