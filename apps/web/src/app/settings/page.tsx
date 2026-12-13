"use client";

import React, { useState } from "react";
import { AppShell } from "../../components/AppShell";
import { StatusBadge } from "../../components/StatusBadge";
import { apiFetch, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [last4, setLast4] = useState(user?.nationalIdLast4 || "");
  const [feedback, setFeedback] = useState<string | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch("/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setFeedback("Password updated and all previous refresh sessions revoked.");
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : "Password update failed.");
    }
  };

  const handleRevokeAll = async () => {
    setFeedback(null);
    try {
      await apiFetch("/auth/sessions/revoke-all", { method: "POST" });
      setFeedback("All active refresh sessions revoked.");
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : "Failed to revoke sessions.");
    }
  };

  const handleKycVerify = async () => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ kycStatus: string; providerRef: string }>("/auth/kyc-verify", {
        method: "POST",
        body: JSON.stringify({ nationalIdLast4: last4 }),
      });
      await refreshUser();
      setFeedback(`Identity verification status: ${res.kycStatus} (${res.providerRef}).`);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : "KYC verification failed.");
    }
  };

  return (
    <AppShell
      title="Security & Profile Settings"
      subtitle="Manage password updates, active session control, and CKYC / Aadhaar verification"
    >
      {feedback && (
        <div className="mb-4 border border-[#E4E2DC] bg-white px-4 py-3 text-xs font-semibold rounded-sm">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
            Account Identity &amp; CKYC Verification
          </h2>
          <div className="text-xs space-y-1.5 bg-[#F7F6F2] border border-[#E4E2DC] p-4 rounded-sm">
            <p><strong>Name:</strong> {user?.fullName}</p>
            <p><strong>Email:</strong> {user?.email}</p>
            <p><strong>Role:</strong> {user?.role}</p>
            <div className="flex items-center gap-2 pt-1">
              <strong>KYC Status:</strong> <StatusBadge status={user?.kycStatus || "UNVERIFIED"} />
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              maxLength={4}
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              placeholder="Last 4 digits (e.g. 4821)"
              className="border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs font-mono-num rounded-sm flex-1"
            />
            <button
              type="button"
              onClick={handleKycVerify}
              className="bg-[#0C1118] text-white px-4 py-2 text-xs font-bold rounded-sm"
            >
              Verify KYC
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#E4E2DC] p-6 rounded-sm space-y-5">
          <form onSubmit={handlePasswordChange} className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0F1419]">
              Rotate Password
            </h2>
            <input
              type="password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
            />
            <input
              type="password"
              required
              placeholder="New password (min 10 chars, 1 uppercase, 1 digit)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2 text-xs rounded-sm"
            />
            <button
              type="submit"
              className="bg-[#C84B13] hover:bg-[#A83C0D] text-white px-4 py-2 text-xs font-bold rounded-sm"
            >
              Update Password
            </button>
          </form>

          <div className="pt-4 border-t border-[#E4E2DC]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
              Session Revocation
            </h3>
            <button
              type="button"
              onClick={handleRevokeAll}
              className="border border-red-300 text-red-700 hover:bg-red-50 px-4 py-2 text-xs font-bold rounded-sm"
            >
              Sign Out All Active Devices
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
