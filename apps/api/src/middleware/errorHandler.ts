import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "./auth.js";
import { logger } from "../lib/logger.js";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} not found`,
      requestId: req.requestId,
    },
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        requestId: req.requestId,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
        requestId: req.requestId,
      },
    });
  }

  // PostgreSQL unique violation / check violation safe mapping
  const pgErr = err as { code?: string; constraint?: string; message?: string };
  if (pgErr?.code === "23505") {
    return res.status(409).json({
      error: {
        code: "CONFLICT_DUPLICATE",
        message: "Duplicate operation or conflicting unique record detected.",
        requestId: req.requestId,
      },
    });
  }
  if (pgErr?.code === "23514" || pgErr?.code === "23503") {
    return res.status(400).json({
      error: {
        code: "DATA_INTEGRITY_ERROR",
        message: "Operation violates database integrity rules.",
        requestId: req.requestId,
      },
    });
  }

  logger.error("unhandled_error", {
    requestId: req.requestId,
    path: req.originalUrl,
    errorMessage: err instanceof Error ? err.message : String(err),
  });

  return res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred.",
      requestId: req.requestId,
    },
  });
}
