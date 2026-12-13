import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db/client.js";
import { AppError, authenticate, requireRoles } from "../middleware/auth.js";
import { toIsoDateString } from "../lib/dates.js";
import {
  evaluateEligibilityViaAnalytics,
  scoreAnomalyViaAnalytics,
} from "../services/analyticsClient.js";
import { recordAudit } from "../services/auditService.js";
import {
  executePaymentSandboxPayout,
  sendSandboxNotification,
} from "../services/integrationsService.js";

export const claimsRouter = Router();

const createClaimSchema = z.object({
  policyId: z.string().uuid(),
  incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  incidentType: z.string().min(2).max(100),
  incidentLocation: z.string().min(2).max(200),
  description: z.string().min(10).max(2000),
  claimedAmount: z.number().positive().max(25000000),
  idempotencyKey: z.string().min(4).max(120),
});

claimsRouter.get("/", authenticate, async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const params: unknown[] = [];
    const conditions: string[] = [];

    if (req.user!.role === "POLICYHOLDER") {
      params.push(req.user!.id);
      conditions.push(`c.claimant_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM claims c ${whereClause}`,
      params
    );

    params.push(limit, offset);
    const rowsRes = await db.query(
      `SELECT c.*, pol.policy_number, pol.coverage_amount, pol.deductible_amount,
              p.code AS product_code, p.name AS product_name, p.category AS product_category,
              u.full_name AS claimant_name, u.email AS claimant_email,
              off.full_name AS assigned_officer_name
       FROM claims c
       JOIN policies pol ON pol.id = c.policy_id
       JOIN products p ON p.id = pol.product_id
       JOIN users u ON u.id = c.claimant_id
       LEFT JOIN users off ON off.id = c.assigned_officer_id
       ${whereClause}
       ORDER BY c.created_at DESC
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

claimsRouter.get("/appeals/all", authenticate, async (req, res, next) => {
  try {
    const isSelfOnly = req.user!.role === "POLICYHOLDER";
    const rows = await db.query(
      `SELECT a.*, c.claim_number, c.status AS claim_status, c.claimed_amount,
              u.full_name AS submitted_by_name
       FROM claim_appeals a
       JOIN claims c ON c.id = a.claim_id
       JOIN users u ON u.id = a.submitted_by
       ${isSelfOnly ? "WHERE c.claimant_id = $1" : ""}
       ORDER BY a.created_at DESC`,
      isSelfOnly ? [req.user!.id] : []
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

claimsRouter.get("/settlements/all", authenticate, async (req, res, next) => {
  try {
    const isSelfOnly = req.user!.role === "POLICYHOLDER";
    const rows = await db.query(
      `SELECT s.*, c.claim_number, c.incident_type, pol.policy_number,
              u.full_name AS claimant_name, auth.full_name AS authorized_by_name
       FROM settlements s
       JOIN claims c ON c.id = s.claim_id
       JOIN policies pol ON pol.id = s.policy_id
       JOIN users u ON u.id = c.claimant_id
       JOIN users auth ON auth.id = s.authorized_by
       ${isSelfOnly ? "WHERE c.claimant_id = $1" : ""}
       ORDER BY s.created_at DESC`,
      isSelfOnly ? [req.user!.id] : []
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

claimsRouter.post("/", authenticate, async (req, res, next) => {
  try {
    const body = createClaimSchema.parse(req.body);

    // 1. Check idempotency replay first
    const replay = await db.query(`SELECT * FROM claims WHERE policy_id = $1 AND idempotency_key = $2`, [
      body.policyId,
      body.idempotencyKey,
    ]);
    if (replay.rows.length > 0) {
      return res.json({ data: replay.rows[0], idempotentReplay: true });
    }

    // 2. Load policy + coverage rule + prior approved claims
    const polRes = await db.query<{
      id: string;
      policy_number: string;
      policyholder_id: string;
      product_id: string;
      status: string;
      coverage_amount: string;
      deductible_amount: string;
      effective_date: string;
      expiry_date: string;
      exclusions: string[];
    }>(`SELECT * FROM policies WHERE id = $1`, [body.policyId]);
    const policy = polRes.rows[0];
    if (!policy) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");

    if (req.user!.role === "POLICYHOLDER" && policy.policyholder_id !== req.user!.id) {
      throw new AppError(403, "FORBIDDEN", "You cannot file a claim on another policyholder's policy.");
    }

    const ruleRes = await db.query<{ waiting_period_days: number }>(
      `SELECT waiting_period_days FROM coverage_rules WHERE product_id = $1 AND is_current = TRUE`,
      [policy.product_id]
    );
    const waitingDays = ruleRes.rows[0]?.waiting_period_days ?? 0;

    const priorRes = await db.query<{ total: string; count: string }>(
      `SELECT COALESCE(SUM(approved_amount), 0)::text AS total, COUNT(*)::text AS count
       FROM claims WHERE policy_id = $1 AND status IN ('APPROVED', 'SETTLED', 'CLOSED')`,
      [policy.id]
    );
    const priorTotal = Number(priorRes.rows[0]?.total || 0);
    const priorCount = Number(priorRes.rows[0]?.count || 0);

    // 3. Server-side eligibility verification via FastAPI engine
    const effDate = toIsoDateString(policy.effective_date);
    const expDate = toIsoDateString(policy.expiry_date);
    const eligibility = await evaluateEligibilityViaAnalytics(
      {
        policy_status: policy.status,
        effective_date: effDate,
        expiry_date: expDate,
        incident_date: body.incidentDate,
        waiting_period_days: waitingDays,
        coverage_amount: Number(policy.coverage_amount),
        deductible_amount: Number(policy.deductible_amount),
        claimed_amount: body.claimedAmount,
        incident_type: body.incidentType,
        description: body.description,
        policy_exclusions: Array.isArray(policy.exclusions) ? policy.exclusions : [],
        prior_approved_total: priorTotal,
      },
      req.requestId
    );

    if (!eligibility.eligible) {
      throw new AppError(422, "CLAIM_INELIGIBLE", eligibility.reasons.join(" "), {
        eligibility,
      });
    }

    // 4. Duplicate incident fingerprint check
    const fingerprint = crypto
      .createHash("sha256")
      .update(
        `${policy.id}|${body.incidentDate}|${body.incidentType.trim().toLowerCase()}|${body.claimedAmount.toFixed(2)}`
      )
      .digest("hex");

    const dupCheck = await db.query(
      `SELECT id, claim_number FROM claims WHERE policy_id = $1 AND incident_fingerprint = $2`,
      [policy.id, fingerprint]
    );
    if (dupCheck.rows.length > 0) {
      throw new AppError(
        409,
        "DUPLICATE_CLAIM",
        `A matching claim (${(dupCheck.rows[0] as { claim_number: string }).claim_number}) already exists for this policy and incident.`
      );
    }

    // 5. Advisory anomaly scoring
    const daysSinceInception = Math.floor(
      (new Date(body.incidentDate).getTime() - new Date(effDate).getTime()) / 86400000
    );
    const anomaly = await scoreAnomalyViaAnalytics(
      {
        claim_id: "pending",
        claimed_amount: body.claimedAmount,
        coverage_amount: Number(policy.coverage_amount),
        days_since_inception: daysSinceInception,
        prior_claims_on_policy: priorCount,
        documents_count: 0,
      },
      req.requestId
    );

    const claimNumber = `CLM-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

    const created = await withTransaction(async (tx) => {
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO claims
          (claim_number, policy_id, claimant_id, incident_date, incident_type, incident_location, description, claimed_amount, deductible_applied, idempotency_key, incident_fingerprint, status, eligibility_snapshot, anomaly_score, anomaly_flags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'SUBMITTED', $12::jsonb, $13, $14::jsonb)
         RETURNING *`,
        [
          claimNumber,
          policy.id,
          policy.policyholder_id,
          body.incidentDate,
          body.incidentType.trim(),
          body.incidentLocation.trim(),
          body.description.trim(),
          body.claimedAmount,
          Number(policy.deductible_amount),
          body.idempotencyKey,
          fingerprint,
          JSON.stringify(eligibility),
          Number(anomaly.anomaly_score),
          JSON.stringify(anomaly.flags),
        ]
      );
      const claim = ins.rows[0];
      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "CLAIM_SUBMITTED",
          entityType: "CLAIM",
          entityId: claim.id,
          afterState: { claimNumber, claimedAmount: body.claimedAmount, anomalyScore: anomaly.anomaly_score },
          ipAddress: req.ip,
        },
        tx
      );
      return claim;
    });

    res.status(201).json({ data: created, eligibility, anomaly, idempotentReplay: false });
  } catch (err) {
    next(err);
  }
});

claimsRouter.get("/:id", authenticate, async (req, res, next) => {
  try {
    const claimRes = await db.query<{ claimant_id: string }>(
      `SELECT c.*, pol.policy_number, pol.coverage_amount, pol.deductible_amount, pol.effective_date, pol.expiry_date, pol.exclusions,
              p.code AS product_code, p.name AS product_name, p.required_evidence,
              u.full_name AS claimant_name, u.email AS claimant_email,
              off.full_name AS assigned_officer_name
       FROM claims c
       JOIN policies pol ON pol.id = c.policy_id
       JOIN products p ON p.id = pol.product_id
       JOIN users u ON u.id = c.claimant_id
       LEFT JOIN users off ON off.id = c.assigned_officer_id
       WHERE c.id = $1`,
      [req.params.id]
    );
    const claim = claimRes.rows[0];
    if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");

    if (req.user!.role === "POLICYHOLDER" && claim.claimant_id !== req.user!.id) {
      throw new AppError(403, "FORBIDDEN", "Access denied to another policyholder's claim.");
    }

    const [documents, assessments, appeals, settlement] = await Promise.all([
      db.query(`SELECT id, document_type, original_filename, mime_type, size_bytes, checksum_sha256, scan_status, created_at FROM claim_documents WHERE claim_id = $1 ORDER BY created_at DESC`, [req.params.id]),
      db.query(`SELECT ca.*, u.full_name AS assessor_name FROM claim_assessments ca JOIN users u ON u.id = ca.assessor_id WHERE ca.claim_id = $1 ORDER BY ca.created_at DESC`, [req.params.id]),
      db.query(`SELECT a.*, u.full_name AS submitted_by_name FROM claim_appeals a JOIN users u ON u.id = a.submitted_by WHERE a.claim_id = $1 ORDER BY a.created_at DESC`, [req.params.id]),
      db.query(`SELECT * FROM settlements WHERE claim_id = $1`, [req.params.id]),
    ]);

    res.json({
      data: {
        ...claim,
        documents: documents.rows,
        assessments: assessments.rows,
        appeals: appeals.rows,
        settlement: settlement.rows[0] || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

claimsRouter.post(
  "/:id/completeness",
  authenticate,
  requireRoles("CLAIMS_OFFICER", "UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          passed: z.boolean(),
          notes: z.string().min(3).max(500),
        })
        .parse(req.body);

      const updated = await withTransaction(async (tx) => {
        const cRes = await tx.query<{ id: string; status: string }>(
          `SELECT id, status FROM claims WHERE id = $1 FOR UPDATE`,
          [req.params.id]
        );
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");
        if (!["SUBMITTED", "COMPLETENESS_CHECK"].includes(claim.status)) {
          throw new AppError(409, "INVALID_STATE", `Claim in status '${claim.status}' cannot run completeness check.`);
        }

        const docsRes = await tx.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM claim_documents WHERE claim_id = $1`,
          [claim.id]
        );
        if (body.passed && Number(docsRes.rows[0]?.count || 0) === 0) {
          throw new AppError(422, "EVIDENCE_MISSING", "Cannot pass completeness check without at least one uploaded evidence document.");
        }

        const nextStatus = body.passed ? "UNDER_REVIEW" : "COMPLETENESS_CHECK";
        const resUpd = await tx.query(
          `UPDATE claims
           SET status = $1, completeness_passed = $2, assigned_officer_id = COALESCE(assigned_officer_id, $3), version = version + 1, updated_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [nextStatus, body.passed, req.user!.id, claim.id]
        );

        await tx.query(
          `INSERT INTO claim_assessments (claim_id, assessor_id, decision, rationale)
           VALUES ($1, $2, $3, $4)`,
          [claim.id, req.user!.id, body.passed ? "COMPLETENESS_PASS" : "COMPLETENESS_FAIL", body.notes]
        );

        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: body.passed ? "CLAIM_COMPLETENESS_PASSED" : "CLAIM_COMPLETENESS_FAILED",
            entityType: "CLAIM",
            entityId: claim.id,
            afterState: { nextStatus, notes: body.notes },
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

claimsRouter.post(
  "/:id/assess",
  authenticate,
  requireRoles("CLAIMS_OFFICER", "UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          decision: z.enum(["APPROVE", "REJECT"]),
          approvedAmount: z.number().nonnegative().optional(),
          rationale: z.string().min(5).max(1000),
          expectedVersion: z.number().int().positive().optional(),
        })
        .parse(req.body);

      const result = await withTransaction(async (tx) => {
        const cRes = await tx.query<{
          id: string;
          claim_number: string;
          policy_id: string;
          claimant_id: string;
          status: string;
          claimed_amount: string;
          deductible_applied: string;
          version: number;
        }>(`SELECT * FROM claims WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");

        if (body.expectedVersion !== undefined && claim.version !== body.expectedVersion) {
          throw new AppError(409, "CONCURRENT_MODIFICATION", "Claim was modified concurrently. Refresh and retry.");
        }

        // Critical Domain Rule: A claim must not be approved twice!
        if (["APPROVED", "SETTLED", "CLOSED"].includes(claim.status)) {
          throw new AppError(409, "CLAIM_ALREADY_DECIDED", `Claim is already '${claim.status}' and cannot be approved again.`);
        }
        if (!["SUBMITTED", "COMPLETENESS_CHECK", "UNDER_REVIEW", "APPEALED"].includes(claim.status)) {
          throw new AppError(409, "INVALID_CLAIM_TRANSITION", `Cannot assess claim from status '${claim.status}'.`);
        }

        const polRes = await tx.query<{ coverage_amount: string; deductible_amount: string }>(
          `SELECT coverage_amount, deductible_amount FROM policies WHERE id = $1`,
          [claim.policy_id]
        );
        const pol = polRes.rows[0]!;

        let finalApproved = 0;
        if (body.decision === "APPROVE") {
          const maxNet = Math.max(
            Math.min(Number(claim.claimed_amount), Number(pol.coverage_amount)) - Number(pol.deductible_amount),
            0
          );
          finalApproved = body.approvedAmount ?? maxNet;
          if (finalApproved <= 0 || finalApproved > maxNet) {
            throw new AppError(
              422,
              "INVALID_PAYOUT_AMOUNT",
              `Approved payout must be > $0 and <= $${maxNet.toFixed(2)} (after $${pol.deductible_amount} deductible).`
            );
          }
        }

        const nextStatus = body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
        const updRes = await tx.query(
          `UPDATE claims
           SET status = $1, approved_amount = $2, assigned_officer_id = COALESCE(assigned_officer_id, $3), completeness_passed = TRUE, version = version + 1, updated_at = NOW()
           WHERE id = $4 AND version = $5
           RETURNING *`,
          [nextStatus, body.decision === "APPROVE" ? finalApproved : 0, req.user!.id, claim.id, claim.version]
        );
        if (updRes.rowCount === 0) {
          throw new AppError(409, "CONCURRENT_MODIFICATION", "Concurrent claim approval blocked.");
        }

        await tx.query(
          `INSERT INTO claim_assessments (claim_id, assessor_id, decision, recommended_payout, rationale, exclusions_checked, effective_date_verified)
           VALUES ($1, $2, $3, $4, $5, TRUE, TRUE)`,
          [claim.id, req.user!.id, body.decision, finalApproved, body.rationale]
        );

        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: `CLAIM_${nextStatus}`,
            entityType: "CLAIM",
            entityId: claim.id,
            beforeState: { status: claim.status, version: claim.version },
            afterState: { status: nextStatus, approvedAmount: finalApproved, rationale: body.rationale },
            ipAddress: req.ip,
          },
          tx
        );

        return updRes.rows[0];
      });

      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

claimsRouter.post("/:id/appeals", authenticate, async (req, res, next) => {
  try {
    const body = z
      .object({
        appealReason: z.string().min(10).max(1000),
        supportingNotes: z.string().max(1000).optional(),
      })
      .parse(req.body);

    const created = await withTransaction(async (tx) => {
      const cRes = await tx.query<{ id: string; claimant_id: string; status: string }>(
        `SELECT id, claimant_id, status FROM claims WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const claim = cRes.rows[0];
      if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");

      if (req.user!.role === "POLICYHOLDER" && claim.claimant_id !== req.user!.id) {
        throw new AppError(403, "FORBIDDEN", "You can only appeal your own claims.");
      }
      if (claim.status !== "REJECTED") {
        throw new AppError(409, "APPEAL_NOT_ALLOWED", "Only rejected claims can be appealed.");
      }

      const ins = await tx.query(
        `INSERT INTO claim_appeals (claim_id, submitted_by, appeal_reason, supporting_notes, status)
         VALUES ($1, $2, $3, $4, 'OPEN')
         RETURNING *`,
        [claim.id, req.user!.id, body.appealReason, body.supportingNotes ?? null]
      );
      await tx.query(`UPDATE claims SET status = 'APPEALED', version = version + 1, updated_at = NOW() WHERE id = $1`, [
        claim.id,
      ]);

      await recordAudit(
        {
          requestId: req.requestId,
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: "CLAIM_APPEAL_SUBMITTED",
          entityType: "CLAIM_APPEAL",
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

claimsRouter.post(
  "/:id/appeals/:appealId/resolve",
  authenticate,
  requireRoles("UNDERWRITER", "CLAIMS_OFFICER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          outcome: z.enum(["UPHELD", "OVERTURNED_APPROVED"]),
          resolutionNotes: z.string().min(5).max(1000),
          revisedPayout: z.number().positive().optional(),
        })
        .parse(req.body);

      const updated = await withTransaction(async (tx) => {
        const aRes = await tx.query<{ id: string; claim_id: string; status: string }>(
          `SELECT * FROM claim_appeals WHERE id = $1 AND claim_id = $2 FOR UPDATE`,
          [req.params.appealId, req.params.id]
        );
        const appeal = aRes.rows[0];
        if (!appeal) throw new AppError(404, "APPEAL_NOT_FOUND", "Appeal not found.");
        if (!["OPEN", "UNDER_REVIEW"].includes(appeal.status)) {
          throw new AppError(409, "APPEAL_ALREADY_RESOLVED", "Appeal has already been resolved.");
        }

        const cRes = await tx.query<{ id: string; claimed_amount: string; deductible_applied: string }>(
          `SELECT id, claimed_amount, deductible_applied FROM claims WHERE id = $1 FOR UPDATE`,
          [appeal.claim_id]
        );
        const claim = cRes.rows[0]!;

        const payout =
          body.outcome === "OVERTURNED_APPROVED"
            ? body.revisedPayout ??
              Math.max(Number(claim.claimed_amount) - Number(claim.deductible_applied), 1)
            : null;

        const resApp = await tx.query(
          `UPDATE claim_appeals
           SET status = $1, reviewer_id = $2, resolution_notes = $3, revised_payout = $4, resolved_at = NOW()
           WHERE id = $5 RETURNING *`,
          [body.outcome, req.user!.id, body.resolutionNotes, payout, appeal.id]
        );

        await tx.query(
          `UPDATE claims
           SET status = $1, approved_amount = COALESCE($2, approved_amount), version = version + 1, updated_at = NOW()
           WHERE id = $3`,
          [body.outcome === "OVERTURNED_APPROVED" ? "APPROVED" : "CLOSED", payout, claim.id]
        );

        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: `APPEAL_${body.outcome}`,
            entityType: "CLAIM_APPEAL",
            entityId: appeal.id,
            afterState: body,
            ipAddress: req.ip,
          },
          tx
        );

        return resApp.rows[0];
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

claimsRouter.post(
  "/:id/settle",
  authenticate,
  requireRoles("FINANCE_OFFICER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          idempotencyKey: z.string().min(4).max(120),
          paymentMethod: z.enum(["ACH_SANDBOX", "WIRE_SANDBOX", "CHECK_SANDBOX"]).default("ACH_SANDBOX"),
        })
        .parse(req.body);

      // Check idempotent replay for the same settlement request key
      const existingByKey = await db.query<{ claim_id: string }>(
        `SELECT * FROM settlements WHERE idempotency_key = $1`,
        [body.idempotencyKey]
      );
      if (existingByKey.rows.length > 0) {
        if (existingByKey.rows[0].claim_id !== req.params.id) {
          throw new AppError(409, "IDEMPOTENCY_KEY_MISMATCH", "Idempotency key already used for a different claim.");
        }
        return res.json({ data: existingByKey.rows[0], idempotentReplay: true });
      }

      const settled = await withTransaction(async (tx) => {
        const cRes = await tx.query<{
          id: string;
          claim_number: string;
          policy_id: string;
          claimant_id: string;
          status: string;
          claimed_amount: string;
          approved_amount: string | null;
          deductible_applied: string;
          version: number;
        }>(`SELECT * FROM claims WHERE id = $1 FOR UPDATE`, [req.params.id]);
        const claim = cRes.rows[0];
        if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");

        // Critical Capstone Rule: A claim must not be paid twice!
        if (claim.status === "SETTLED") {
          throw new AppError(409, "CLAIM_ALREADY_SETTLED", "Claim has already been settled and paid.");
        }
        if (claim.status !== "APPROVED") {
          throw new AppError(409, "CLAIM_NOT_APPROVED", `Claim status '${claim.status}' must be APPROVED before settlement.`);
        }

        const existingSettlement = await tx.query(`SELECT id FROM settlements WHERE claim_id = $1`, [claim.id]);
        if (existingSettlement.rows.length > 0) {
          throw new AppError(409, "DUPLICATE_SETTLEMENT_BLOCKED", "A settlement already exists for this claim.");
        }

        const netPayout = Number(claim.approved_amount || 0);
        if (netPayout <= 0) {
          throw new AppError(422, "INVALID_APPROVED_AMOUNT", "Approved payout amount must be greater than zero.");
        }

        const payoutRes = await executePaymentSandboxPayout({
          idempotencyKey: body.idempotencyKey,
          amount: netPayout.toFixed(2),
          claimNumber: claim.claim_number,
          paymentMethod: body.paymentMethod,
        });

        const ins = await tx.query(
          `INSERT INTO settlements
            (claim_id, policy_id, authorized_by, idempotency_key, gross_approved_amount, deductible_subtracted, net_payout_amount, payment_method, provider_reference, status, paid_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PAID', NOW())
           RETURNING *`,
          [
            claim.id,
            claim.policy_id,
            req.user!.id,
            body.idempotencyKey,
            Number(claim.claimed_amount),
            Number(claim.deductible_applied),
            netPayout,
            body.paymentMethod,
            payoutRes.providerReference,
          ]
        );

        await tx.query(
          `UPDATE claims SET status = 'SETTLED', version = version + 1, updated_at = NOW() WHERE id = $1`,
          [claim.id]
        );

        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "CLAIM_SETTLED_PAID",
            entityType: "SETTLEMENT",
            entityId: (ins.rows[0] as { id: string }).id,
            afterState: {
              claimId: claim.id,
              netPayout,
              providerReference: payoutRes.providerReference,
            },
            ipAddress: req.ip,
          },
          tx
        );

        const claimantRes = await tx.query<{ email: string }>(`SELECT email FROM users WHERE id = $1`, [
          claim.claimant_id,
        ]);

        return { settlement: ins.rows[0], email: claimantRes.rows[0]?.email, claimNumber: claim.claim_number };
      });

      if (settled.email) {
        await sendSandboxNotification({
          recipient: settled.email,
          subject: `Claim Settlement Paid: ${settled.claimNumber}`,
          channel: "EMAIL",
          idempotencyKey: `notify-settle-${settled.claimNumber}`,
          body: `Settlement reference ${(settled.settlement as { provider_reference: string }).provider_reference} has been disbursed.`,
        });
      }

      res.status(201).json({ data: settled.settlement, idempotentReplay: false });
    } catch (err) {
      next(err);
    }
  }
);
