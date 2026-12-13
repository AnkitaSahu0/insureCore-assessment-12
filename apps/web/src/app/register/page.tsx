"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { z } from "zod";
import { Navbar } from "../../components/Navbar";
import { ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const registerSchema = z.object({
  fullName: z.string().min(2, "Full name must be at least 2 characters."),
  email: z.string().email("Enter a valid email address."),
  phone: z.string().optional(),
  nationalIdLast4: z
    .string()
    .regex(/^\d{4}$/, "Provide exactly 4 digits.")
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
    .regex(/[0-9]/, "Password must include at least one number."),
});

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    nationalIdLast4: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Check registration fields.");
      return;
    }

    setSubmitting(true);
    try {
      await register({
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone || undefined,
        nationalIdLast4: parsed.data.nationalIdLast4 || undefined,
        password: parsed.data.password,
      });
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Registration failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg bg-white border border-[#E4E2DC] rounded-sm shadow-sm overflow-hidden">
          <div className="bg-[#0C1118] text-white px-6 py-6 border-b border-white/10">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-widest mb-1.5">
              <UserPlus className="h-3.5 w-3.5 text-[#C84B13]" />
              Policyholder Enrollment
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Create your InsureCore account</h1>
            <p className="mt-1 text-xs text-slate-400">
              Request quotes, bind active policies, upload evidence, and track claim settlements.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 rounded-sm"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Full Legal Name
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Aarav Kulkarni"
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm focus:bg-white focus:border-[#0F1419] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91-98201-44510"
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm focus:bg-white focus:border-[#0F1419] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="aarav.kulkarni@example.in"
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm focus:bg-white focus:border-[#0F1419] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                  ID Last 4 (KYC)
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={form.nationalIdLast4}
                  onChange={(e) => setForm({ ...form, nationalIdLast4: e.target.value })}
                  placeholder="1234"
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm font-mono-num rounded-sm focus:bg-white focus:border-[#0F1419] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 10 chars, 1 uppercase, 1 number"
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3 py-2.5 text-sm rounded-sm focus:bg-white focus:border-[#0F1419] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#C84B13] hover:bg-[#A83C0D] disabled:opacity-60 px-4 py-3 text-sm font-bold text-white rounded-sm transition-colors"
            >
              {submitting ? "Creating Account..." : "Create Account & Enter Workspace"}
            </button>

            <p className="text-center text-xs text-[#64748B] pt-2">
              Already registered?{" "}
              <Link href="/login" className="font-bold text-[#0F1419] hover:text-[#C84B13]">
                Sign in here
              </Link>
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
