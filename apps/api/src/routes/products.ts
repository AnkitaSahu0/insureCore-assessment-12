import { Router } from "express";
import { z } from "zod";
import { db, withTransaction } from "../db/client.js";
import { AppError, authenticate, requireRoles } from "../middleware/auth.js";
import { recordAudit } from "../services/auditService.js";

export const productsRouter = Router();

productsRouter.get("/", async (_req, res, next) => {
  try {
    const resProducts = await db.query(
      `SELECT p.*, cr.waiting_period_days, cr.deductible_options
       FROM products p
       LEFT JOIN coverage_rules cr ON cr.product_id = p.id AND cr.is_current = TRUE
       WHERE p.is_active = TRUE
       ORDER BY p.category, p.code`
    );
    res.json({ data: resProducts.rows });
  } catch (err) {
    next(err);
  }
});

productsRouter.get("/:id", async (req, res, next) => {
  try {
    const resProduct = await db.query(
      `SELECT p.*, cr.waiting_period_days, cr.deductible_options, cr.risk_multipliers
       FROM products p
       LEFT JOIN coverage_rules cr ON cr.product_id = p.id AND cr.is_current = TRUE
       WHERE p.id = $1`,
      [req.params.id]
    );
    if (resProduct.rows.length === 0) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Insurance product not found.");
    }
    res.json({ data: resProduct.rows[0] });
  } catch (err) {
    next(err);
  }
});

productsRouter.post(
  "/:id/rules",
  authenticate,
  requireRoles("UNDERWRITER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          ruleVersion: z.string().regex(/^\d{4}\.\d+\.\d+$/),
          waitingPeriodDays: z.number().int().min(0).max(365),
          deductibleOptions: z.array(z.number().nonnegative()).min(1),
          riskMultipliers: z.record(z.number().positive()),
        })
        .parse(req.body);

      const result = await withTransaction(async (tx) => {
        await tx.query(`UPDATE coverage_rules SET is_current = FALSE WHERE product_id = $1`, [
          req.params.id,
        ]);
        const inserted = await tx.query(
          `INSERT INTO coverage_rules (product_id, rule_version, risk_multipliers, deductible_options, waiting_period_days, is_current, approved_by)
           VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, TRUE, $6)
           RETURNING *`,
          [
            req.params.id,
            body.ruleVersion,
            JSON.stringify(body.riskMultipliers),
            JSON.stringify(body.deductibleOptions),
            body.waitingPeriodDays,
            req.user!.id,
          ]
        );
        await tx.query(`UPDATE products SET rule_version = $1 WHERE id = $2`, [
          body.ruleVersion,
          req.params.id,
        ]);
        await recordAudit(
          {
            requestId: req.requestId,
            actorId: req.user!.id,
            actorRole: req.user!.role,
            action: "COVERAGE_RULE_PUBLISHED",
            entityType: "PRODUCT",
            entityId: req.params.id,
            afterState: body,
            ipAddress: req.ip,
          },
          tx
        );
        return inserted.rows[0];
      });

      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);
