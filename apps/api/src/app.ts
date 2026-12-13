import compression from "compression";
import cors from "cors";
import express from "express";
import fs from "fs";
import helmet from "helmet";
import path from "path";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import { env } from "./config/env.js";
import { checkDbHealth } from "./db/client.js";
import { seedDatabase } from "./db/seed.js";
import { metrics } from "./lib/metrics.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { adminRouter } from "./routes/admin.js";
import { analyticsRouter } from "./routes/analytics.js";
import { auditRouter } from "./routes/audit.js";
import { authRouter } from "./routes/auth.js";
import { claimsRouter } from "./routes/claims.js";
import { documentsRouter } from "./routes/documents.js";
import { policiesRouter } from "./routes/policies.js";
import { productsRouter } from "./routes/products.js";
import { quotesRouter } from "./routes/quotes.js";
import { webhooksRouter } from "./routes/webhooks.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", true);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: "2mb" }));
  app.use(requestIdMiddleware);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "insurecore-api", timestamp: new Date().toISOString() });
  });

  app.get("/ready", async (_req, res) => {
    const dbReady = await checkDbHealth();
    if (!dbReady) {
      return res.status(503).json({ status: "not_ready", dbReady: false });
    }
    res.json({ status: "ready", dbReady: true });
  });

  app.get("/metrics", (_req, res) => {
    res.json(metrics.snapshot());
  });

  // OpenAPI / Swagger UI (Assessment 13)
  const openApiPath = path.resolve(__dirname, "../../../docs/openapi.yaml");
  if (fs.existsSync(openApiPath)) {
    const spec = YAML.parse(fs.readFileSync(openApiPath, "utf8"));
    app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(spec));
    app.get("/api/v1/openapi.json", (_req, res) => res.json(spec));
  }

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/products", productsRouter);
  app.use("/api/v1/quotes", quotesRouter);
  app.use("/api/v1/policies", policiesRouter);
  app.use("/api/v1/claims", claimsRouter);
  app.use("/api/v1/documents", documentsRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/audit", auditRouter);
  app.use("/api/v1/admin", adminRouter);
  app.use("/api/v1/webhooks", webhooksRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

let vercelApp: express.Express | null = null;
let vercelSeedPromise: Promise<void> | null = null;

async function ensureVercelReady() {
  if (!vercelSeedPromise) {
    vercelSeedPromise = seedDatabase().catch((err) => {
      vercelSeedPromise = null;
      throw err;
    });
  }
  return vercelSeedPromise;
}

export default async function handler(req: express.Request, res: express.Response) {
  await ensureVercelReady();
  if (!vercelApp) {
    vercelApp = createApp();
  }
  return vercelApp(req, res);
}
