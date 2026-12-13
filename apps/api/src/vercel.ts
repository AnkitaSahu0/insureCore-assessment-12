import type { IncomingMessage, ServerResponse } from "http";
import { createApp } from "./app.js";
import { seedDatabase } from "./db/seed.js";

const app = createApp();
let readyPromise: Promise<void> | null = null;

function ensureReady() {
  if (!readyPromise) {
    readyPromise = seedDatabase().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureReady();
  return app(req as any, res as any);
}
