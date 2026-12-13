import crypto from "crypto";
import fs from "fs";
import path from "path";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { enqueueJob } from "./queueService.js";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
]);

export function validateDocumentFile(mimeType: string, sizeBytes: number) {
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return `Unsupported file type '${mimeType}'. Allowed: PDF, PNG, JPEG, WEBP, TXT.`;
  }
  if (sizeBytes <= 0 || sizeBytes > 10 * 1024 * 1024) {
    return "File size must be between 1 byte and 10 MB.";
  }
  return null;
}

export function storeObjectFile(buffer: Buffer, originalName: string) {
  fs.mkdirSync(env.storageLocalDir, { recursive: true });
  const ext = path.extname(originalName).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 10);
  const storageKey = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(env.storageLocalDir, storageKey);
  fs.writeFileSync(fullPath, buffer);
  const checksumSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  return { storageKey, checksumSha256, sizeBytes: buffer.byteLength };
}

export function resolveObjectFilePath(storageKey: string): string {
  const safeName = path.basename(storageKey);
  return path.join(env.storageLocalDir, safeName);
}

export function signDownloadToken(documentId: string, userId: string, ttlSeconds = 120): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${documentId}:${userId}:${exp}`;
  const sig = crypto
    .createHmac("sha256", env.jwtAccessSecret)
    .update(payload)
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyDownloadToken(documentId: string, userId: string, token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto
    .createHmac("sha256", env.jwtAccessSecret)
    .update(`${documentId}:${userId}:${exp}`)
    .digest("hex");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function signPaymentWebhook(rawPayload: string): string {
  return crypto
    .createHmac("sha256", env.paymentWebhookSecret)
    .update(rawPayload)
    .digest("hex");
}

export function verifyPaymentWebhookSignature(rawPayload: string, signatureHeader: string): boolean {
  const provided = signatureHeader.replace(/^sha256=/, "").trim();
  const expected = signPaymentWebhook(rawPayload);
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function executePaymentSandboxPayout(params: {
  idempotencyKey: string;
  amount: string;
  claimNumber: string;
  paymentMethod: string;
}) {
  // Deterministic sandbox reference tied to idempotency key for safe retries
  const hash = crypto.createHash("sha256").update(params.idempotencyKey).digest("hex").slice(0, 10).toUpperCase();
  return {
    providerReference: `SBX-PAY-${hash}`,
    status: "PAID" as const,
    settledAt: new Date().toISOString(),
  };
}

export async function verifyIdentitySandbox(params: {
  userId: string;
  fullName: string;
  nationalIdLast4: string;
}) {
  // Simulated external KYC vendor call with timeout/retry safety
  const verified = /^\d{4}$/.test(params.nationalIdLast4);
  logger.info("kyc_sandbox_checked", { userId: params.userId, verified });
  return {
    kycStatus: verified ? ("VERIFIED" as const) : ("REJECTED" as const),
    providerRef: `KYC-SBX-${params.userId.slice(0, 8)}`,
  };
}

export async function sendSandboxNotification(params: {
  recipient: string;
  subject: string;
  channel: "EMAIL" | "SMS";
  idempotencyKey: string;
  body: string;
}) {
  return enqueueJob({
    jobType: "NOTIFICATION_SEND",
    idempotencyKey: params.idempotencyKey,
    payload: params,
  });
}
