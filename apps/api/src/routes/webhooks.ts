import { Router } from "express";
import { db } from "../db/client.js";
import { AppError } from "../middleware/auth.js";
import { verifyPaymentWebhookSignature } from "../services/integrationsService.js";

export const webhooksRouter = Router();

webhooksRouter.post("/payment-sandbox", async (req, res, next) => {
  try {
    const signature = req.header("x-insurecore-signature") || "";
    const rawBody = JSON.stringify(req.body || {});
    const validSig = verifyPaymentWebhookSignature(rawBody, signature);
    if (!validSig) {
      throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook HMAC signature verification failed.");
    }

    const eventId = String(req.body?.eventId || "");
    const eventType = String(req.body?.eventType || "PAYMENT_COMPLETED");
    if (!eventId) {
      throw new AppError(400, "EVENT_ID_REQUIRED", "Webhook eventId is required.");
    }

    const existing = await db.query(
      `SELECT id FROM webhook_events WHERE provider = 'payment_sandbox' AND event_id = $1`,
      [eventId]
    );
    if (existing.rows.length > 0) {
      return res.json({ received: true, deduplicated: true });
    }

    await db.query(
      `INSERT INTO webhook_events (provider, event_id, event_type, signature_valid, payload)
       VALUES ('payment_sandbox', $1, $2, TRUE, $3::jsonb)`,
      [eventId, eventType, rawBody]
    );

    if (eventType === "SETTLEMENT_PAID" && typeof req.body?.providerReference === "string") {
      await db.query(
        `UPDATE settlements SET status = 'PAID', paid_at = NOW() WHERE provider_reference = $1`,
        [req.body.providerReference]
      );
    }

    res.status(202).json({ received: true, deduplicated: false });
  } catch (err) {
    next(err);
  }
});
