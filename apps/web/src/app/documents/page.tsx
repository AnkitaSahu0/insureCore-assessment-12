"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, FolderLock } from "lucide-react";
import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { API_BASE_URL, apiFetch, ApiError, formatDate } from "../../lib/api";
import type { ClaimDocument } from "../../lib/types";

export default function DocumentsPage() {
  const [error, setError] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["documents"],
    queryFn: () => apiFetch<{ data: ClaimDocument[] }>("/documents"),
  });

  const handleDownload = async (docId: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ downloadUrl: string }>(`/documents/${docId}/signed-url`, {
        method: "POST",
      });
      const origin = API_BASE_URL.replace(/\/api\/v1$/, "");
      window.open(`${origin}${res.downloadUrl}`, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    }
  };

  return (
    <AppShell
      title="Evidence & Document Vault"
      subtitle="Role-isolated document repository with integrity verification and private time-limited download links"
    >
      {error && (
        <div className="mb-4 border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 rounded-sm">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E4E2DC] rounded-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[#E4E2DC] bg-[#F7F6F2] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Filename</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Reference</th>
              <th className="py-3 px-4">Verification ID</th>
              <th className="py-3 px-4">Scan Status</th>
              <th className="py-3 px-4 text-right">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC] text-sm">
            {isLoading && (
              <tr><td colSpan={6} className="p-6 text-center text-[#64748B]">Loading documents...</td></tr>
            )}
            {data?.data.map((doc) => (
              <tr key={doc.id}>
                <td className="py-3.5 px-4 text-xs">
                  <div className="font-semibold text-[#0F1419] flex items-center gap-1.5">
                    <FolderLock className="h-3.5 w-3.5 text-[#C84B13]" />
                    {doc.original_filename}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    {(doc.size_bytes / 1024).toFixed(1)} KB • {formatDate(doc.created_at)}
                  </div>
                </td>
                <td className="py-3.5 px-4 font-mono-num text-xs">{doc.document_type}</td>
                <td className="py-3.5 px-4 font-mono-num text-xs text-[#475569]">
                  {doc.claim_number || doc.policy_number || "—"}
                </td>
                <td className="py-3.5 px-4 font-mono-num text-[11px] text-[#64748B]">
                  {doc.checksum_sha256.slice(0, 16)}…
                </td>
                <td className="py-3.5 px-4"><StatusBadge status={doc.scan_status} /></td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleDownload(doc.id)}
                    className="inline-flex items-center gap-1.5 border border-[#E4E2DC] hover:border-[#0F1419] px-3 py-1.5 text-xs font-bold rounded-sm"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Signed Download
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
