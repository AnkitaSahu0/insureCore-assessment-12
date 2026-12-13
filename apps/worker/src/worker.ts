import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const redisUrl = process.env.REDIS_URL || "";
const databaseUrl = process.env.DATABASE_URL || "";
const useEmbeddedQueue = process.env.USE_EMBEDDED_QUEUE !== "false";

async function startWorker() {
  if (useEmbeddedQueue || !redisUrl) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        message: "InsureCore worker running in embedded DB-backed mode (Redis disabled for local dev)",
      })
    );
    return;
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

  const worker = new Worker(
    "insurecore-jobs",
    async (job) => {
      const { jobId, documentId } = job.data as { jobId?: string; documentId?: string };
      if (jobId) {
        await pool.query(
          `UPDATE background_jobs SET status = 'PROCESSING', attempts = attempts + 1, updated_at = NOW() WHERE id = $1`,
          [jobId]
        );
      }
      if (job.name === "DOCUMENT_SCAN" && documentId) {
        await pool.query(`UPDATE claim_documents SET scan_status = 'VERIFIED' WHERE id = $1`, [documentId]);
      }
      if (jobId) {
        await pool.query(
          `UPDATE background_jobs SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [jobId]
        );
      }
    },
    { connection: connection as unknown as any, concurrency: 5 }
  );

  worker.on("failed", async (job, err) => {
    const jobId = (job?.data as { jobId?: string } | undefined)?.jobId;
    if (jobId) {
      const dead = (job?.attemptsMade ?? 0) >= (job?.opts.attempts ?? 3);
      await pool.query(
        `UPDATE background_jobs SET status = $2, last_error = $3, updated_at = NOW() WHERE id = $1`,
        [jobId, dead ? "DEAD_LETTER" : "FAILED", err.message]
      );
    }
  });

  const shutdown = async () => {
    await worker.close();
    await connection.quit();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startWorker().catch((err) => {
  console.error("Worker startup error:", err);
  process.exit(1);
});
