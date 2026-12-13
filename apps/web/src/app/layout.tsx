import type { Metadata } from "next";
import { Providers } from "../components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "InsureCore — Digital Insurance Policy, Underwriting & Claims Platform",
  description:
    "Deterministic underwriting, versioned coverage rules, evidence-backed claims adjudication, and idempotent payout settlement.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-[#C84B13] selection:text-white">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
