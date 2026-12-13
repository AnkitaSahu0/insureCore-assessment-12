import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db/client.js";
import { AppError, authenticate, requireRoles } from "../middleware/auth.js";
import { toIsoDateString } from "../lib/dates.js";
import { recordAudit } from "../services/auditService.js";
import { calculateQuoteViaAnalytics } from "../services/analyticsClient.js";

export const policiesRouter = Router();

policiesRouter.get("/", authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (req.user!.role === "POLICYHOLDER") {
      params.push(req.user!.id);
      conditions.push(`pol.policyholder_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`pol.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM policies pol ${whereClause}`,
      params
    );

    params.push(limit, offset);
    const rowsRes = await db.query(
      `SELECT pol.*, p.code AS product_code, p.name AS product_name, p.category AS product_category,
              u.full_name AS policyholder_name, u.email AS policyholder_email
       FROM policies pol
       JOIN products p ON p.id = pol.product_id
       JOIN users u ON u.id = pol.policyholder_id
       ${whereClause}
       ORDER BY pol.created_at DESC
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

policiesRouter.get("/endorsements/all", authenticate, async (req, res, next) => {
  try {
    const isSelfOnly = req.user!.role === "POLICYHOLDER";
    const rows = await db.query(
      `SELECT e.*, pol.policy_number, u.full_name AS requested_by_name
       FROM endorsements e
       JOIN policies pol ON pol.id = e.policy_id
       JOIN users u ON u.id = e.requested_by
       ${isSelfOnly ? "WHERE pol.policyholder_id = $1" : ""}
       ORDER BY e.created_at DESC`,
      isSelfOnly ? [req.user!.id] : []
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

policiesRouter.get("/renewals/all", authenticate, async (req, res, next) => {
  try {
    const isSelfOnly = req.user!.role === "POLICYHOLDER";
    const rows = await db.query(
      `SELECT r.*, pol.policy_number, pol.expiry_date, pol.annual_premium AS current_premium,
              p.name AS product_name, u.full_name AS policyholder_name
       FROM renewals r
       JOIN policies pol ON pol.id = r.policy_id
       JOIN products p ON p.id = pol.product_id
       JOIN users u ON u.id = pol.policyholder_id
       ${isSelfOnly ? "WHERE pol.policyholder_id = $1" : ""}
       ORDER BY r.created_at DESC`,
      isSelfOnly ? [req.user!.id] : []
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

policiesRouter.get("/:id", authenticate, async (req, res, next) => {
  try {
    const polRes = await db.query<{ policyholder_id: string }>(
      `SELECT pol.*, p.code AS product_code, p.name AS product_name, p.category AS product_category,
              u.full_name AS policyholder_name, u.email AS policyholder_email
       FROM policies pol
       JOIN products p ON p.id = pol.product_id
       JOIN users u ON u.id = pol.policyholder_id
       WHERE pol.id = $1`,
      [req.params.id]
    );
    const policy = polRes.rows[0];
    if (!policy) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");

    if (req.user!.role === "POLICYHOLDER" && policy.policyholder_id !== req.user!.id) {
      throw new AppError(403, "FORBIDDEN", "Access denied to another policyholder's policy.");
    }

    const [parties, endorsements, renewals, claims, payments] = await Promise.all([
      db.query(`SELECT * FROM insured_parties WHERE policy_id = $1 ORDER BY created_at`, [req.params.id]),
      db.query(`SELECT * FROM endorsements WHERE policy_id = $1 ORDER BY created_at DESC`, [req.params.id]),
      db.query(`SELECT * FROM renewals WHERE policy_id = $1 ORDER BY created_at DESC`, [req.params.id]),
      db.query(`SELECT id, claim_number, incident_date, incident_type, claimed_amount, approved_amount, status, created_at FROM claims WHERE policy_id = $1 ORDER BY created_at DESC`, [req.params.id]),
      db.query(`SELECT * FROM premium_payments WHERE policy_id = $1 ORDER BY created_at DESC`, [req.params.id]),
    ]);

    res.json({
      data: {
        ...policy,
        insuredParties: parties.rows,
        endorsements: endorsements.rows,
        renewals: renewals.rows,
        claims: claims.rows,
        payments: payments.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

policiesRouter.post("/:id/endorsements", authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        endorsementType: z.enum([
          "COVERAGE_CHANGE",
          "DEDUCTIBLE_CHANGE",
          "ADD_INSURED_PARTY",
          "RISK_DETAIL_UPDATE",
        ]),
        reason: z.string().min(5).max(500),
        changes: z.record(z.unknown()),
      })
      .parse(req.body);

    const polRes = await db.query<{
      id: string;
      policyholder_id: string;
      status: string;
      coverage_amount: string;
      annual_premium: string;
    }>(`SELECT * FROM policies WHERE id = $1`, [req.params.id]);
    const policy = polRes.rows[0];
    if (!policy) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");

    if (req.user!.role === "POLICYHOLDER" && policy.policyholder_id !== req.user!.id) {
      throw new AppError(403, "FORBIDDEN", "Cannot request endorsement on another user's policy.");
    }
    if (policy.status !== "ACTIVE") {
      throw new AppError(409, "POLICY_INACTIVE", "Only active policies can be endorsed.");
    }

    let delta = 0;
    if (typeof body.changes.new_coverage === "number") {
      const ratio = body.changes.new_coverage / Number(policy.coverage_amount);
      delta = Number(((Number(policy.annual_premium) * ratio - Number(policy.annual_premium)) * 0.5).toFixed(2));
    }

    const created = await withTransaction(async (tx) => {
      const ins = await tx.query(
        `INSERT INTO endorsements (policy_id, requested_by, endorsement_type, reason, changes, premium_delta, status)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, 'PENDING')
         RETURNING *`,
        [policy.id, req.user!.id, body.endorsementType, body.reason, JSON.stringify(body.changes), delta]
      );
      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "ENDORSEMENT_REQUESTED",
          entityType: "ENDORSEMENT",
          entityId: (ins.rows[0] as { id: string }).id,
          afterState: body,
          ipAddress: req.ip,
        },
        tx
      );
      return ins.rows[0];
    });

    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
});

policiesRouter.post(
  "/:id/endorsements/:endorsementId/review",
  authenticate,
  requireRoles("UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z.object({ decision: z.enum(["APPROVED", "REJECTED"]) }).parse(req.body);

      const updated = await withTransaction(async (tx) => {
        const endRes = await tx.query<{
          id: string;
          policy_id: string;
          endorsement_type: string;
          changes: Record<string, unknown>;
          premium_delta: string;
          status: string;
        }>(`SELECT * FROM endorsements WHERE id = $1 AND policy_id = $2 FOR UPDATE`, [
          req.params.endorsementId,
          req.params.id,
        ]);
        const end = endRes.rows[0];
        if (!end) throw new AppError(404, "ENDORSEMENT_NOT_FOUND", "Endorsement not found.");
        if (end.status !== "PENDING") {
          throw new AppError(409, "ENDORSEMENT_ALREADY_REVIEWED", "Endorsement has already been reviewed.");
        }

        const nextStatus = body.decision === "APPROVED" ? "APPLIED" : "REJECTED";
        const resUpd = await tx.query(
          `UPDATE endorsements SET status = $1, reviewed_by = $2, reviewed_at = NOW() WHERE id = $3 RETURNING *`,
          [nextStatus, req.user!.id, end.id]
        );

        if (body.decision === "APPROVED") {
          if (typeof end.changes.new_coverage === "number") {
            await tx.query(
              `UPDATE policies
               SET coverage_amount = $1, annual_premium = GREATEST(annual_premium + $2, 120), version = version + 1, updated_at = NOW()
               WHERE id = $3`,
              [end.changes.new_coverage, Number(end.premium_delta), end.policy_id]
            );
          }
          if (end.endorsement_type === "ADD_INSURED_PARTY" && typeof end.changes.full_name === "string") {
            await tx.query(
              `INSERT INTO insured_parties (policy_id, full_name, relationship, coverage_share_pct)
               VALUES ($1, $2, $3, 50.00)`,
              [end.policy_id, end.changes.full_name, String(end.changes.relationship || "DEPENDENT")]
            );
          }
        }

        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: `ENDORSEMENT_${nextStatus}`,
            entityType: "ENDORSEMENT",
            entityId: end.id,
            afterState: { status: nextStatus, changes: end.changes },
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

policiesRouter.post(
  "/:id/renewals",
  authenticate,
  requireRoles("INSURANCE_AGENT", "UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const polRes = await db.query<{
        id: string;
        product_id: string;
        coverage_amount: string;
        deductible_amount: string;
        expiry_date: string;
        status: string;
      }>(`SELECT * FROM policies WHERE id = $1`, [req.params.id]);
      const pol = polRes.rows[0];
      if (!pol) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");

      const prodRes = await db.query<{
        code: string;
        category: "AUTO" | "PROPERTY" | "HEALTH" | "COMMERCIAL" | "LIFE";
      }>(`SELECT code, category FROM products WHERE id = $1`, [pol.product_id]);
      const prod = prodRes.rows[0]!;

      const claimsCountRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM claims WHERE policy_id = $1`,
        [pol.id]
      );

      const pricing = await calculateQuoteViaAnalytics(
        {
          product_code: prod.code,
          category: prod.category,
          rule_version: "2026.2.0",
          coverage_amount: Number(pol.coverage_amount),
          deductible_amount: Number(pol.deductible_amount),
          age_band: "35_TO_54",
          prior_claims_count: Number(claimsCountRes.rows[0]?.count || 0),
          location_tier: "TIER_2",
          safety_discount: false,
        },
        req.requestId
      );

      const eff = toIsoDateString(pol.expiry_date);
      const expObj = new Date(eff);
      expObj.setFullYear(expObj.getFullYear() + 1);
      const exp = expObj.toISOString().slice(0, 10);

      const created = await db.query(
        `INSERT INTO renewals (policy_id, proposed_effective_date, proposed_expiry_date, proposed_premium, rule_version, eligibility_notes, status)
         VALUES ($1, $2, $3, $4, '2026.2.0', $5, 'OFFERED')
         RETURNING *`,
        [
          pol.id,
          eff,
          exp,
          Number(pricing.annual_premium),
          `Re-rated under rule 2026.2.0 (${pricing.risk_band} risk band).`,
        ]
      );

      await recordAudit({
        requestId: req.requestId,
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "RENEWAL_OFFERED",
        entityType: "RENEWAL",
        entityId: (created.rows[0] as { id: string }).id,
        afterState: created.rows[0],
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

policiesRouter.post("/:id/renewals/:renewalId/accept", authenticate, async (req, res, next) => {
  try {
    const result = await withTransaction(async (tx) => {
      const renRes = await tx.query<{
        id: string;
        policy_id: string;
        proposed_effective_date: string;
        proposed_expiry_date: string;
        proposed_premium: string;
        rule_version: string;
        status: string;
      }>(`SELECT * FROM renewals WHERE id = $1 AND policy_id = $2 FOR UPDATE`, [
        req.params.renewalId,
        req.params.id,
      ]);
      const renewal = renRes.rows[0];
      if (!renewal) throw new AppError(404, "RENEWAL_NOT_FOUND", "Renewal offer not found.");
      if (renewal.status !== "OFFERED") {
        throw new AppError(409, "RENEWAL_NOT_OFFERED", `Renewal already in status '${renewal.status}'.`);
      }

      const polRes = await tx.query<{
        id: string;
        policyholder_id: string;
        agent_id: string | null;
        underwriter_id: string | null;
        product_id: string;
        coverage_amount: string;
        deductible_amount: string;
        exclusions: unknown;
      }>(`SELECT * FROM policies WHERE id = $1`, [renewal.policy_id]);
      const oldPol = polRes.rows[0]!;

      if (req.user!.role === "POLICYHOLDER" && oldPol.policyholder_id !== req.user!.id) {
        throw new AppError(403, "FORBIDDEN", "Cannot accept renewal for another user's policy.");
      }

      const newPolicyNumber = `POL-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
      const newPolRes = await tx.query<{ id: string }>(
        `INSERT INTO policies
          (policy_number, policyholder_id, agent_id, underwriter_id, product_id, rule_version, coverage_amount, deductible_amount, annual_premium, effective_date, expiry_date, status, exclusions)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ACTIVE', $12::jsonb)
         RETURNING *`,
        [
          newPolicyNumber,
          oldPol.policyholder_id,
          oldPol.agent_id,
          oldPol.underwriter_id,
          oldPol.product_id,
          renewal.rule_version,
          oldPol.coverage_amount,
          oldPol.deductible_amount,
          renewal.proposed_premium,
          toIsoDateString(renewal.proposed_effective_date),
          toIsoDateString(renewal.proposed_expiry_date),
          JSON.stringify(oldPol.exclusions || []),
        ]
      );
      const newPol = newPolRes.rows[0];

      await tx.query(`UPDATE renewals SET status = 'ACCEPTED', new_policy_id = $1, updated_at = NOW() WHERE id = $2`, [
        newPol.id,
        renewal.id,
      ]);

      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "RENEWAL_ACCEPTED",
          entityType: "POLICY",
          entityId: newPol.id,
          afterState: { previousPolicyId: oldPol.id, newPolicyNumber },
          ipAddress: req.ip,
        },
        tx
      );

      return newPol;
    });

    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
});

policiesRouter.post("/:id/pay", authenticate, async (req, res, next) => {
  try {
    const body = z.object({ idempotencyKey: z.string().min(4).max(120) }).parse(req.body);
    const existing = await db.query(`SELECT * FROM premium_payments WHERE idempotency_key = $1`, [
      body.idempotencyKey,
    ]);
    if (existing.rows.length > 0) {
      return res.json({ data: existing.rows[0], idempotentReplay: true });
    }

    const polRes = await db.query<{ id: string; policyholder_id: string; annual_premium: string }>(
      `SELECT id, policyholder_id, annual_premium FROM policies WHERE id = $1`,
      [req.params.id]
    );
    const pol = polRes.rows[0];
    if (!pol) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");

    const providerRef = `SBX-COL-${crypto.createHash("sha256").update(body.idempotencyKey).digest("hex").slice(0, 10).toUpperCase()}`;
    const inserted = await db.query(
      `INSERT INTO premium_payments (policy_id, payer_id, idempotency_key, amount, provider_reference, status)
       VALUES ($1, $2, $3, $4, $5, 'PAID')
       RETURNING *`,
      [pol.id, req.user!.id, body.idempotencyKey, pol.annual_premium, providerRef]
    );

    res.status(201).json({ data: inserted.rows[0], idempotentReplay: false });
  } catch (err) {
    next(err);
  }
});
