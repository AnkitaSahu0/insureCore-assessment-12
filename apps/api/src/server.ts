import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDb } from "./db/client.js";
import { seedDatabase } from "./db/seed.js";
import { logger } from "./lib/logger.js";
import { closeQueue } from "./services/queueService.js";

async function bootstrap() {
  await seedDatabase();
  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info("InsureCore API listening", { port: env.port, env: env.nodeEnv });
  });

  const shutdown = async (signal: string) => {
    logger.info("Graceful shutdown initiated", { signal });
    server.close(async () => {
      await closeQueue();
      await closeDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  logger.error("API failed to start", { error: String(err) });
  process.exit(1);
});
