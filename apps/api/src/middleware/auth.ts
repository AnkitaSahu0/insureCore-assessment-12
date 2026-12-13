import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export type UserRole =
  | "POLICYHOLDER"
  | "INSURANCE_AGENT"
  | "UNDERWRITER"
  | "CLAIMS_OFFICER"
  | "FINANCE_OFFICER"
  | "ADMINISTRATOR";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: AuthUser;
    }
  }
}

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.header("authorization");
  const tokenFromQuery = typeof req.query.access_token === "string" ? req.query.access_token : undefined;
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : tokenFromQuery;

  if (!token) {
    return next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
  }

  try {
    const payload = jwt.verify(token, env.jwtAccessSecret) as {
      sub: string;
      email: string;
      role: UserRole;
      fullName: string;
      type?: string;
    };
    if (payload.type && payload.type !== "access") {
      return next(new AppError(401, "INVALID_TOKEN_TYPE", "Access token required."));
    }
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      fullName: payload.fullName,
    };
    return next();
  } catch {
    return next(new AppError(401, "INVALID_TOKEN", "Session expired or token is invalid."));
  }
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
    }
    if (!allowed.includes(req.user.role)) {
      return next(
        new AppError(403, "FORBIDDEN", "You do not have permission to perform this action.", {
          requiredRoles: allowed,
          currentRole: req.user.role,
        })
      );
    }
    return next();
  };
}
