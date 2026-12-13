import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { logger } from "../lib/logger.js";

let bullQueue: Queue | null = null;
let redisConn: Redis | null = null;
let queueClosing = false;
const pendingTimers = new Set<NodeJS.Timeout>();

function getBullQueue(): Queue | null {
  if (env.useEmbeddedQueue || !env.redisUrl) return null;
  if (!bullQueue) {
    redisConn = new Redis(env.redisUrl, { maxRetriesPerRequest: null });
    bullQueue = new Queue("insurecore-jobs", { connection: redisConn as unknown as any });
  }
  return bullQueue;
}

export interface EnqueueJobInput {
  jobType: "DOCUMENT_SCAN" | "NOTIFICATION_SEND" | "SETTLEMENT_DISPATCH" | "BACKUP_VERIFICATION";
  idempotencyKey: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

export async function enqueueJob(input: EnqueueJobInput) {
  const existing = await db.query<{ id: string; status: string }>(
    `SELECT id, status FROM background_jobs WHERE idempotency_key = $1`,
    [input.idempotencyKey]
  );
  if (existing.rows.length > 0) {
    return { id: existing.rows[0].id, deduplicated: true, status: existing.rows[0].status };
  }

  const inserted = await db.query<{ id: string }>(
    `INSERT INTO background_jobs (job_type, idempotency_key, payload, status, max_attempts)
     VALUES ($1, $2, $3::jsonb, 'QUEUED', $4)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id`,
    [input.jobType, input.idempotencyKey, JSON.stringify(input.payload), input.maxAttempts ?? 3]
  );

  const jobId = inserted.rows[0]?.id;
  if (!jobId) {
    return { id: input.idempotencyKey, deduplicated: true, status: "QUEUED" };
  }

  const q = getBullQueue();
  if (q) {
    await q.add(
      input.jobType,
      { jobId, ...input.payload },
      {
        jobId: input.idempotencyKey,
        attempts: input.maxAttempts ?? 3,
        backoff: { type: "exponential", delay: 1000 },
      }
    );
  } else if (!queueClosing) {
    // Embedded resilient immediate processor (non-blocking) for zero-dependency local dev
    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      if (queueClosing) return;
      processEmbeddedJob(jobId).catch((err) => {
        if (!queueClosing) {
          logger.error("embedded_job_error", { jobId, error: String(err) });
        }
      });
    }, 50);
    timer.unref();
    pendingTimers.add(timer);
  }

  return { id: jobId, deduplicated: false, status: "QUEUED" };
}

export async function processEmbeddedJob(jobId: string) {
  const res = await db.query<{
    id: string;
    job_type: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }>(
    `UPDATE background_jobs
     SET status = 'PROCESSING', attempts = attempts + 1, updated_at = NOW()
     WHERE id = $1 AND status IN ('QUEUED', 'FAILED')
     RETURNING id, job_type, payload, attempts, max_attempts`,
    [jobId]
  );
  const job = res.rows[0];
  if (!job) return;

  try {
    if (job.job_type === "DOCUMENT_SCAN") {
      const docId = String(job.payload.documentId || "");
      if (docId) {
        await db.query(
          `UPDATE claim_documents SET scan_status = 'VERIFIED' WHERE id = $1`,
          [docId]
        );
      }
    } else if (job.job_type === "NOTIFICATION_SEND") {
      logger.info("sandbox_notification_dispatched", {
        channel: job.payload.channel || "EMAIL",
        recipient: job.payload.recipient,
        subject: job.payload.subject,
      });
    } else if (job.job_type === "SETTLEMENT_DISPATCH") {
      logger.info("sandbox_settlement_dispatched", {
        settlementId: job.payload.settlementId,
        claimId: job.payload.claimId,
      });
    }

    await db.query(
      `UPDATE background_jobs SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [job.id]
    );
  } catch (err) {
    const nextStatus = job.attempts >= job.max_attempts ? "DEAD_LETTER" : "FAILED";
    await db.query(
      `UPDATE background_jobs SET status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
      [job.id, nextStatus, err instanceof Error ? err.message : String(err)]
    );
  }
}

export async function closeQueue() {
  queueClosing = true;
  for (const t of pendingTimers) {
    clearTimeout(t);
  }
  pendingTimers.clear();
  if (bullQueue) await bullQueue.close();
  if (redisConn) await redisConn.quit();
}
