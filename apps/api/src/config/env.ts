import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, "../../../../.env");
dotenv.config({ path: rootEnvPath });
dotenv.config();

const isVercel = process.env.VERCEL === "1";

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.API_PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || (isVercel ? "*" : "http://localhost:3000"),
  databaseUrl: process.env.DATABASE_URL || "",
  useEmbeddedPg: process.env.USE_EMBEDDED_PG !== "false",
  pgDataDir: isVercel
    ? "/tmp/insurecore-pgdata"
    : path.resolve(__dirname, "../../../../", process.env.PGDATA_DIR || "./data/pgdata"),
  redisUrl: process.env.REDIS_URL || "",
  useEmbeddedQueue: process.env.USE_EMBEDDED_QUEUE !== "false",
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || "dev_only_insurecore_access_secret_rotate_in_production_2026",
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || "dev_only_insurecore_refresh_secret_rotate_in_production_2026",
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || "15m",
  jwtRefreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS || 7),
  analyticsUrl: process.env.ANALYTICS_SERVICE_URL || "http://localhost:8000",
  storageLocalDir: isVercel
    ? "/tmp/insurecore-uploads"
    : path.resolve(__dirname, "../../../../", process.env.STORAGE_LOCAL_DIR || "./data/uploads"),
  paymentWebhookSecret:
    process.env.PAYMENT_SANDBOX_WEBHOOK_SECRET || "insurecore_sandbox_hmac_secret_2026",
};
