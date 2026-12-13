import { Router } from "express";
import { db } from "../db/client.js";
import { authenticate, requireRoles } from "../middleware/auth.js";

export const auditRouter = Router();

auditRouter.get(
  "/",
  authenticate,
  requireRoles("UNDERWRITER", "CLAIMS_OFFICER", "FINANCE_OFFICER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 30)));
      const offset = (page - 1) * limit;
      const entityType = typeof req.query.entityType === "string" ? req.query.entityType : undefined;

      const params: unknown[] = [];
      const conditions: string[] = [];
      if (entityType) {
        params.push(entityType);
        conditions.push(`a.entity_type = $${params.length}`);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM audit_logs a ${whereClause}`,
        params
      );

      params.push(limit, offset);
      const rows = await db.query(
        `SELECT a.*, u.email AS actor_email, u.full_name AS actor_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ${whereClause}
         ORDER BY a.id DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      res.json({
        data: rows.rows,
        pagination: { page, limit, total: Number(countRes.rows[0]?.count || 0) },
      });
    } catch (err) {
      next(err);
    }
  }
);
