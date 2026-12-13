import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { db, withTransaction } from "../db/client.js";
import { AppError, authenticate, type UserRole } from "../middleware/auth.js";
import { recordAudit } from "../services/auditService.js";
import { verifyIdentitySandbox } from "../services/integrationsService.js";

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(200),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30).optional(),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .regex(/[A-Z]/, "Password must contain an uppercase letter")
    .regex(/[0-9]/, "Password must contain a number"),
  nationalIdLast4: z.string().regex(/^\d{4}$/, "Provide last 4 digits of national ID").optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signAccessToken(user: { id: string; email: string; role: UserRole; full_name: string }) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
      type: "access",
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessTtl as jwt.SignOptions["expiresIn"] }
  );
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

async function issueTokenPair(params: {
  user: { id: string; email: string; role: UserRole; full_name: string };
  familyId?: string;
  userAgent?: string;
  ip?: string;
}) {
  const accessToken = signAccessToken(params.user);
  const rawRefresh = crypto.randomBytes(48).toString("hex");
  const tokenHash = hashToken(rawRefresh);
  const familyId = params.familyId || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.jwtRefreshTtlDays * 86400 * 1000);

  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, family_id, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [params.user.id, tokenHash, familyId, params.userAgent ?? null, params.ip ?? null, expiresAt.toISOString()]
  );

  return { accessToken, refreshToken: rawRefresh, expiresIn: env.jwtAccessTtl };
}

authRouter.post("/register", async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();
    const existing = await db.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows.length > 0) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const created = await withTransaction(async (tx) => {
      const resUser = await tx.query<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        kyc_status: string;
      }>(
        `INSERT INTO users (email, full_name, phone, password_hash, role, kyc_status, national_id_last4)
         VALUES ($1, $2, $3, $4, 'POLICYHOLDER', 'UNVERIFIED', $5)
         RETURNING id, email, full_name, role, kyc_status`,
        [email, body.fullName.trim(), body.phone ?? null, passwordHash, body.nationalIdLast4 ?? null]
      );
      const u = resUser.rows[0];
      await recordAudit(
        {
          requestId: req.requestId,
          actorId: u.id,
          actorRole: u.role,
          action: "USER_REGISTERED",
          entityType: "USER",
          entityId: u.id,
          afterState: { email: u.email, role: u.role },
          ipAddress: req.ip,
        },
        tx
      );
      return u;
    });

    const tokens = await issueTokenPair({
      user: created,
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });

    res.status(201).json({
      user: {
        id: created.id,
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        kycStatus: created.kyc_status,
      },
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();
    const resUser = await db.query<{
      id: string;
      email: string;
      full_name: string;
      password_hash: string;
      role: UserRole;
      kyc_status: string;
      is_active: boolean;
      national_id_last4: string | null;
    }>(
      `SELECT id, email, full_name, password_hash, role, kyc_status, is_active, national_id_last4
       FROM users WHERE email = $1`,
      [email]
    );
    const user = resUser.rows[0];
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    if (!user.is_active) {
      throw new AppError(403, "ACCOUNT_DISABLED", "This account has been deactivated.");
    }

    const tokens = await issueTokenPair({
      user,
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });

    await recordAudit({
      requestId: req.requestId,
      actorId: user.id,
      actorRole: user.role,
      action: "USER_LOGIN",
      entityType: "USER",
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        kycStatus: user.kyc_status,
        nationalIdLast4: user.national_id_last4,
      },
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/refresh", async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
    const tokenHash = hashToken(refreshToken);

    const existingRes = await db.query<{
      id: string;
      user_id: string;
      family_id: string;
      expires_at: string;
      revoked_at: string | null;
    }>(`SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1`, [
      tokenHash,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid.");
    }

    // Reuse detection: if a previously revoked refresh token is presented, revoke entire family!
    if (existing.revoked_at) {
      await db.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`, [
        existing.family_id,
      ]);
      throw new AppError(401, "REFRESH_TOKEN_REUSE", "Session revoked due to token reuse detection.");
    }

    if (new Date(existing.expires_at).getTime() < Date.now()) {
      throw new AppError(401, "REFRESH_TOKEN_EXPIRED", "Refresh token expired. Please sign in again.");
    }

    const userRes = await db.query<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      is_active: boolean;
    }>(`SELECT id, email, full_name, role, is_active FROM users WHERE id = $1`, [existing.user_id]);
    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      throw new AppError(401, "ACCOUNT_UNAVAILABLE", "User account is unavailable.");
    }

    await db.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1`, [existing.id]);
    const tokens = await issueTokenPair({
      user,
      familyId: existing.family_id,
      userAgent: req.header("user-agent"),
      ip: req.ip,
    });

    res.json(tokens);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === "string" ? req.body.refreshToken : "";
    if (refreshToken) {
      await db.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1`, [
        hashToken(refreshToken),
      ]);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", authenticate, async (req, res, next) => {
  try {
    const resUser = await db.query<{
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
      role: UserRole;
      kyc_status: string;
      national_id_last4: string | null;
      created_at: string;
    }>(
      `SELECT id, email, full_name, phone, role, kyc_status, national_id_last4, created_at
       FROM users WHERE id = $1`,
      [req.user!.id]
    );
    const u = resUser.rows[0];
    if (!u) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        phone: u.phone,
        role: u.role,
        kycStatus: u.kyc_status,
        nationalIdLast4: u.national_id_last4,
        createdAt: u.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/sessions/revoke-all", authenticate, async (req, res, next) => {
  try {
    await db.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
      req.user!.id,
    ]);
    await recordAudit({
      requestId: req.requestId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "SESSIONS_REVOKED_ALL",
      entityType: "USER",
      entityId: req.user!.id,
      ipAddress: req.ip,
    });
    res.json({ ok: true, message: "All active refresh sessions revoked." });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/password", authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(10).regex(/[A-Z]/).regex(/[0-9]/),
      })
      .parse(req.body);
    const userRes = await db.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = $1`,
      [req.user!.id]
    );
    const u = userRes.rows[0];
    if (!u || !(await bcrypt.compare(body.currentPassword, u.password_hash))) {
      throw new AppError(400, "INVALID_PASSWORD", "Current password is incorrect.");
    }
    const newHash = await bcrypt.hash(body.newPassword, 10);
    await db.query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
      newHash,
      req.user!.id,
    ]);
    await db.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
      req.user!.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/kyc-verify", authenticate, async (req, res, next) => {
  try {
    const body = z.object({ nationalIdLast4: z.string().regex(/^\d{4}$/) }).parse(req.body);
    const result = await verifyIdentitySandbox({
      userId: req.user!.id,
      fullName: req.user!.fullName,
      nationalIdLast4: body.nationalIdLast4,
    });
    await db.query(
      `UPDATE users SET kyc_status = $1, national_id_last4 = $2, updated_at = NOW() WHERE id = $3`,
      [result.kycStatus, body.nationalIdLast4, req.user!.id]
    );
    await recordAudit({
      requestId: req.requestId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "KYC_VERIFICATION_CHECKED",
      entityType: "USER",
      entityId: req.user!.id,
      afterState: result,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
