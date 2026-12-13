import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db/client.js";
import { AppError, authenticate, requireRoles } from "../middleware/auth.js";
import { calculateQuoteViaAnalytics } from "../services/analyticsClient.js";
import { recordAudit } from "../services/auditService.js";
import { sendSandboxNotification } from "../services/integrationsService.js";

export const quotesRouter = Router();

const createQuoteSchema = z.object({
  productId: z.string().uuid(),
  policyholderId: z.string().uuid().optional(),
  coverageAmount: z.number().positive().max(25000000),
  deductibleAmount: z.number().min(0).max(100000),
  ruleVersion: z.enum(["2026.1.0", "2026.2.0"]).default("2026.1.0"),
  ageBand: z.enum(["UNDER_25", "25_TO_34", "35_TO_54", "55_TO_69", "70_PLUS"]).default("35_TO_54"),
  priorClaimsCount: z.number().int().min(0).max(20).default(0),
  locationTier: z.enum(["TIER_1", "TIER_2", "TIER_3"]).default("TIER_2"),
  safetyDiscount: z.boolean().default(false),
});

// Public quote preview (no auth required for homepage & product estimator!)
quotesRouter.post("/preview", async (req, res, next) => {
  try {
    const body = createQuoteSchema.omit({ policyholderId: true }).parse(req.body);
    const prodRes = await db.query<{
      id: string;
      code: string;
      name: string;
      category: "AUTO" | "PROPERTY" | "HEALTH" | "COMMERCIAL" | "LIFE";
      min_coverage: string;
      max_coverage: string;
    }>(`SELECT id, code, name, category, min_coverage, max_coverage FROM products WHERE id = $1 AND is_active = TRUE`, [
      body.productId,
    ]);
    const prod = prodRes.rows[0];
    if (!prod) throw new AppError(404, "PRODUCT_NOT_FOUND", "Selected product not found.");

    if (body.coverageAmount < Number(prod.min_coverage) || body.coverageAmount > Number(prod.max_coverage)) {
      throw new AppError(
        400,
        "COVERAGE_OUT_OF_RANGE",
        `Coverage must be between $${prod.min_coverage} and $${prod.max_coverage} for ${prod.name}.`
      );
    }

    const pricing = await calculateQuoteViaAnalytics(
      {
        product_code: prod.code,
        category: prod.category,
        rule_version: body.ruleVersion,
        coverage_amount: body.coverageAmount,
        deductible_amount: body.deductibleAmount,
        age_band: body.ageBand,
        prior_claims_count: body.priorClaimsCount,
        location_tier: body.locationTier,
        safety_discount: body.safetyDiscount,
      },
      req.requestId
    );
    res.json({ data: pricing });
  } catch (err) {
    next(err);
  }
});

quotesRouter.get("/", authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (req.user!.role === "POLICYHOLDER") {
      params.push(req.user!.id);
      conditions.push(`q.policyholder_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`q.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM quotes q ${whereClause}`,
      params
    );

    params.push(limit, offset);
    const rowsRes = await db.query(
      `SELECT q.*, p.code AS product_code, p.name AS product_name, p.category AS product_category,
              u.full_name AS policyholder_name, u.email AS policyholder_email
       FROM quotes q
       JOIN products p ON p.id = q.product_id
       JOIN users u ON u.id = q.policyholder_id
       ${whereClause}
       ORDER BY q.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      data: rowsRes.rows,
      pagination: { page, limit, total: Number(countRes.rows[0]?.count || 0) },
    });
  } catch (err) {
    next(err);
  }
});

quotesRouter.post("/", authenticate, async (req, res, next) => {
  try {
    const body = createQuoteSchema.parse(req.body);
    const targetPolicyholderId =
      req.user!.role === "POLICYHOLDER" ? req.user!.id : body.policyholderId || req.user!.id;

    const prodRes = await db.query<{
      id: string;
      code: string;
      name: string;
      category: "AUTO" | "PROPERTY" | "HEALTH" | "COMMERCIAL" | "LIFE";
      min_coverage: string;
      max_coverage: string;
    }>(`SELECT id, code, name, category, min_coverage, max_coverage FROM products WHERE id = $1 AND is_active = TRUE`, [
      body.productId,
    ]);
    const prod = prodRes.rows[0];
    if (!prod) throw new AppError(404, "PRODUCT_NOT_FOUND", "Insurance product not found.");

    if (body.coverageAmount < Number(prod.min_coverage) || body.coverageAmount > Number(prod.max_coverage)) {
      throw new AppError(
        400,
        "COVERAGE_OUT_OF_RANGE",
        `Coverage must be between $${prod.min_coverage} and $${prod.max_coverage}.`
      );
    }

    const pricing = await calculateQuoteViaAnalytics(
      {
        product_code: prod.code,
        category: prod.category,
        rule_version: body.ruleVersion,
        coverage_amount: body.coverageAmount,
        deductible_amount: body.deductibleAmount,
        age_band: body.ageBand,
        prior_claims_count: body.priorClaimsCount,
        location_tier: body.locationTier,
        safety_discount: body.safetyDiscount,
      },
      req.requestId
    );

    const status = pricing.requires_underwriter_review ? "UNDERWRITING_REVIEW" : "QUOTED";
    const quoteNumber = `QT-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const validUntil = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);

    const created = await withTransaction(async (tx) => {
      const resQ = await tx.query(
        `INSERT INTO quotes
          (quote_number, policyholder_id, agent_id, product_id, rule_version, coverage_amount, deductible_amount, calculated_premium, risk_band, risk_inputs, pricing_breakdown, status, valid_until)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13)
         RETURNING *`,
        [
          quoteNumber,
          targetPolicyholderId,
          req.user!.role === "INSURANCE_AGENT" ? req.user!.id : null,
          prod.id,
          body.ruleVersion,
          body.coverageAmount,
          body.deductibleAmount,
          Number(pricing.annual_premium),
          pricing.risk_band,
          JSON.stringify({
            age_band: body.ageBand,
            prior_claims_count: body.priorClaimsCount,
            location_tier: body.locationTier,
            safety_discount: body.safetyDiscount,
          }),
          JSON.stringify(pricing.breakdown),
          status,
          validUntil,
        ]
      );
      const q = resQ.rows[0] as { id: string };
      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "QUOTE_CREATED",
          entityType: "QUOTE",
          entityId: q.id,
          afterState: { quoteNumber, status, calculatedPremium: pricing.annual_premium },
          ipAddress: req.ip,
        },
        tx
      );
      return resQ.rows[0];
    });

    res.status(201).json({ data: created, pricing });
  } catch (err) {
    next(err);
  }
});

quotesRouter.post(
  "/:id/review",
  authenticate,
  requireRoles("UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          decision: z.enum(["APPROVED", "DECLINED"]),
          notes: z.string().min(3).max(500).optional(),
        })
        .parse(req.body);

      const updated = await withTransaction(async (tx) => {
        const qRes = await tx.query<{ id: string; status: string }>(
          `SELECT id, status FROM quotes WHERE id = $1 FOR UPDATE`,
          [req.params.id]
        );
        const q = qRes.rows[0];
        if (!q) throw new AppError(404, "QUOTE_NOT_FOUND", "Quote not found.");
        if (!["QUOTED", "UNDERWRITING_REVIEW"].includes(q.status)) {
          throw new AppError(409, "INVALID_QUOTE_STATE", `Quote in status '${q.status}' cannot be reviewed.`);
        }

        const resUpd = await tx.query(
          `UPDATE quotes SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
          [body.decision, q.id]
        );
        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: `QUOTE_${body.decision}`,
            entityType: "QUOTE",
            entityId: q.id,
            beforeState: { status: q.status },
            afterState: { status: body.decision, notes: body.notes },
            ipAddress: req.ip,
          },
          tx
        );
        return resUpd.rows[0];
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

quotesRouter.post("/:id/bind", authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(req.body || {});

    const bound = await withTransaction(async (tx) => {
      const qRes = await tx.query<{
        id: string;
        policyholder_id: string;
        agent_id: string | null;
        product_id: string;
        rule_version: string;
        coverage_amount: string;
        deductible_amount: string;
        calculated_premium: string;
        status: string;
      }>(`SELECT * FROM quotes WHERE id = $1 FOR UPDATE`, [req.params.id]);
      const q = qRes.rows[0];
      if (!q) throw new AppError(404, "QUOTE_NOT_FOUND", "Quote not found.");

      if (req.user!.role === "POLICYHOLDER" && q.policyholder_id !== req.user!.id) {
        throw new AppError(403, "FORBIDDEN", "You can only bind your own quotes.");
      }
      if (!["QUOTED", "APPROVED"].includes(q.status)) {
        throw new AppError(
          409,
          "QUOTE_NOT_BINDABLE",
          `Quote status '${q.status}' is not eligible for policy issuance.`
        );
      }

      const prodRes = await tx.query<{ exclusions: unknown }>(
        `SELECT exclusions FROM products WHERE id = $1`,
        [q.product_id]
      );
      const userRes = await tx.query<{ full_name: string; email: string }>(
        `SELECT full_name, email FROM users WHERE id = $1`,
        [q.policyholder_id]
      );

      const effDate = body.effectiveDate || new Date().toISOString().slice(0, 10);
      const expDateObj = new Date(effDate);
      expDateObj.setFullYear(expDateObj.getFullYear() + 1);
      const expDate = expDateObj.toISOString().slice(0, 10);
      const policyNumber = `POL-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

      const polRes = await tx.query<{ id: string; policy_number: string }>(
        `INSERT INTO policies
          (policy_number, quote_id, policyholder_id, agent_id, underwriter_id, product_id, rule_version, coverage_amount, deductible_amount, annual_premium, effective_date, expiry_date, status, exclusions)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'ACTIVE', $13::jsonb)
         RETURNING *`,
        [
          policyNumber,
          q.id,
          q.policyholder_id,
          q.agent_id,
          req.user!.role === "UNDERWRITER" ? req.user!.id : null,
          q.product_id,
          q.rule_version,
          q.coverage_amount,
          q.deductible_amount,
          q.calculated_premium,
          effDate,
          expDate,
          JSON.stringify(prodRes.rows[0]?.exclusions || []),
        ]
      );
      const policy = polRes.rows[0];

      await tx.query(
        `INSERT INTO insured_parties (policy_id, full_name, relationship, coverage_share_pct)
         VALUES ($1, $2, 'PRIMARY', 100.00)`,
        [policy.id, userRes.rows[0]?.full_name || "Primary Insured"]
      );

      await tx.query(`UPDATE quotes SET status = 'BOUND', updated_at = NOW() WHERE id = $1`, [q.id]);

      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "POLICY_ISSUED_FROM_QUOTE",
          entityType: "POLICY",
          entityId: policy.id,
          afterState: { policyNumber, quoteId: q.id, effectiveDate: effDate, expiryDate: expDate },
          ipAddress: req.ip,
        },
        tx
      );

      return { policy, email: userRes.rows[0]?.email };
    });

    if (bound.email) {
      await sendSandboxNotification({
        recipient: bound.email,
        subject: `Policy Issued: ${(bound.policy as { policy_number: string }).policy_number}`,
        channel: "EMAIL",
        idempotencyKey: `policy-bind-${(bound.policy as { id: string }).id}`,
        body: "Your InsureCore policy is now active.",
      });
    }

    res.status(201).json({ data: bound.policy });
  } catch (err) {
    next(err);
  }
});
