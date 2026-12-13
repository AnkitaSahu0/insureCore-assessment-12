import { Router } from "express";
import { db } from "../db/client.js";
import { toIsoDateString } from "../lib/dates.js";
import { authenticate, requireRoles } from "../middleware/auth.js";
import { summarizeAnalyticsViaService } from "../services/analyticsClient.js";

export const analyticsRouter = Router();

analyticsRouter.get(
  "/summary",
  authenticate,
  requireRoles("INSURANCE_AGENT", "UNDERWRITER", "CLAIMS_OFFICER", "FINANCE_OFFICER", "ADMINISTRATOR"),
  async (req, res, next) => {
    try {
      const claimsRes = await db.query<{
        id: string;
        policy_id: string;
        product_category: string;
        status: string;
        claimed_amount: string;
        approved_amount: string | null;
        coverage_amount: string;
        effective_date: string;
        incident_date: string;
        created_at: string;
        settled_at: string | null;
      }>(
        `SELECT c.id, c.policy_id, p.category AS product_category, c.status,
                c.claimed_amount, c.approved_amount, pol.coverage_amount,
                pol.effective_date, c.incident_date, c.created_at, s.paid_at AS settled_at
         FROM claims c
         JOIN policies pol ON pol.id = c.policy_id
         JOIN products p ON p.id = pol.product_id
         LEFT JOIN settlements s ON s.claim_id = c.id`
      );

      const claimsPayload = claimsRes.rows.map((r) => ({
        claim_id: r.id,
        policy_id: r.policy_id,
        product_category: r.product_category,
        status: r.status,
        claimed_amount: String(r.claimed_amount),
        approved_amount: r.approved_amount ? String(r.approved_amount) : null,
        coverage_amount: String(r.coverage_amount),
        policy_effective_date: toIsoDateString(r.effective_date),
        incident_date: toIsoDateString(r.incident_date),
        created_at: new Date(r.created_at).toISOString(),
        settled_at: r.settled_at ? new Date(r.settled_at).toISOString() : null,
        prior_policy_claims: 0,
      }));

      const serviceResult = await summarizeAnalyticsViaService(claimsPayload, req.requestId);
      if (serviceResult) {
        return res.json({ data: serviceResult, source: "fastapi" });
      }

      // Deterministic local summary fallback if FastAPI is offline
      const byStatus: Record<string, number> = {};
      let totalClaimed = 0;
      let totalApproved = 0;
      for (const c of claimsRes.rows) {
        byStatus[c.status] = (byStatus[c.status] || 0) + 1;
        totalClaimed += Number(c.claimed_amount);
        totalApproved += Number(c.approved_amount || 0);
      }

      res.json({
        source: "local-fallback",
        data: {
          total_claims: claimsRes.rows.length,
          total_claimed_amount: totalClaimed.toFixed(2),
          total_approved_amount: totalApproved.toFixed(2),
          approval_rate_pct: "0.00",
          avg_processing_hours: 0,
          median_processing_hours: 0,
          flagged_anomaly_count: 0,
          by_status: byStatus,
          by_category: [],
          advisory_only: true,
          automated_underwriting: false,
          disclaimer:
            "Advisory synthetic analytics only. All underwriting, claim approval, and settlement decisions require explicit human authorization.",
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

analyticsRouter.get("/dashboard-overview", authenticate, async (req, res, next) => {
  try {
    const isSelf = req.user!.role === "POLICYHOLDER";
    const params = isSelf ? [req.user!.id] : [];

    const [policies, quotes, claims, settlements] = await Promise.all([
      db.query<{ total: string; active: string }>(
        `SELECT COUNT(*)::text AS total, COUNT(*) FILTER (WHERE status = 'ACTIVE')::text AS active FROM policies ${isSelf ? "WHERE policyholder_id = $1" : ""}`,
        params
      ),
      db.query<{ total: string; pending_uw: string }>(
        `SELECT COUNT(*)::text AS total, COUNT(*) FILTER (WHERE status = 'UNDERWRITING_REVIEW')::text AS pending_uw FROM quotes ${isSelf ? "WHERE policyholder_id = $1" : ""}`,
        params
      ),
      db.query<{ total: string; open_review: string; approved: string; settled: string; total_claimed: string }>(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE status IN ('SUBMITTED','COMPLETENESS_CHECK','UNDER_REVIEW','APPEALED'))::text AS open_review,
                COUNT(*) FILTER (WHERE status = 'APPROVED')::text AS approved,
                COUNT(*) FILTER (WHERE status = 'SETTLED')::text AS settled,
                COALESCE(SUM(claimed_amount), 0)::text AS total_claimed
         FROM claims ${isSelf ? "WHERE claimant_id = $1" : ""}`,
        params
      ),
      db.query<{ total_paid: string; payout_count: string }>(
        isSelf
          ? `SELECT COALESCE(SUM(s.net_payout_amount), 0)::text AS total_paid, COUNT(*)::text AS payout_count FROM settlements s JOIN claims c ON c.id = s.claim_id WHERE c.claimant_id = $1`
          : `SELECT COALESCE(SUM(net_payout_amount), 0)::text AS total_paid, COUNT(*)::text AS payout_count FROM settlements`,
        params
      ),
    ]);

    res.json({
      data: {
        policiesTotal: Number(policies.rows[0]?.total || 0),
        policiesActive: Number(policies.rows[0]?.active || 0),
        quotesTotal: Number(quotes.rows[0]?.total || 0),
        quotesPendingUnderwriting: Number(quotes.rows[0]?.pending_uw || 0),
        claimsTotal: Number(claims.rows[0]?.total || 0),
        claimsOpenReview: Number(claims.rows[0]?.open_review || 0),
        claimsAwaitingSettlement: Number(claims.rows[0]?.approved || 0),
        claimsSettled: Number(claims.rows[0]?.settled || 0),
        totalClaimedVolume: Number(claims.rows[0]?.total_claimed || 0).toFixed(2),
        totalSettledPaid: Number(settlements.rows[0]?.total_paid || 0).toFixed(2),
        settlementsCount: Number(settlements.rows[0]?.payout_count || 0),
      },
    });
  } catch (err) {
    next(err);
  }
});
