import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger.js";
import { metrics } from "../lib/metrics.js";

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header("x-request-id");
  const requestId = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);

  const start = performance.now();
  res.on("finish", () => {
    const durationMs = Number((performance.now() - start).toFixed(2));
    const routePattern = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    metrics.record(req.method, routePattern, res.statusCode, durationMs);
    logger.info("http_request", {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      actorId: req.user?.id,
    });
  });

  next();
}
