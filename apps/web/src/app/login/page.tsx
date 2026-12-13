"use client";

import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { z } from "zod";
import { Navbar } from "../../components/Navbar";
import { ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Invalid input.");
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach authentication server.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#E4E2DC] rounded-sm shadow-sm overflow-hidden">
          <div className="bg-[#0C1118] text-white px-6 py-6 border-b border-white/10">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-widest mb-1.5">
              <Lock className="h-3.5 w-3.5 text-[#C84B13]" />
              Authenticated Access
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Sign in to InsureCore</h1>
            <p className="mt-1 text-xs text-slate-400">
              Enter your policyholder, agent, underwriter, officer, or administrator credentials.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {error && (
              <div
                role="alert"
                className="border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 rounded-sm"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@insurecore.in"
                className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3.5 py-2.5 text-sm text-[#0F1419] rounded-sm focus:border-[#0F1419] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full border border-[#E4E2DC] bg-[#F7F6F2] px-3.5 py-2.5 pr-10 text-sm text-[#0F1419] rounded-sm focus:border-[#0F1419] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F1419]"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#C84B13] hover:bg-[#A83C0D] disabled:opacity-60 px-4 py-3 text-sm font-bold text-white rounded-sm transition-colors"
            >
              {submitting ? "Authenticating..." : "Sign In"}
            </button>

            <div className="pt-4 border-t border-[#E4E2DC] flex items-center justify-between text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#047857]" />
                Encrypted Session Security
              </span>
              <Link href="/register" className="font-bold text-[#0F1419] hover:text-[#C84B13]">
                Create Policyholder Account
              </Link>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
