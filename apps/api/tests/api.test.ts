import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";
import request from "supertest";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closeDb, db, resetDbForTests } from "../src/db/client.js";
import { seedDatabase, SEED_USERS } from "../src/db/seed.js";
import { signPaymentWebhook } from "../src/services/integrationsService.js";
import { closeQueue } from "../src/services/queueService.js";

let app: ReturnType<typeof createApp>;
let pglite: PGlite;

async function loginAs(email: string, password: string) {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body as { accessToken: string; refreshToken: string; user: { id: string; role: string } };
}

beforeAll(async () => {
  process.env.PGLITE_MEMORY = "true";
  pglite = new PGlite();
  await pglite.waitReady;
  resetDbForTests(pglite);
  await seedDatabase();
  app = createApp();
});

afterAll(async () => {
  await closeQueue();
  await closeDb();
});

describe("InsureCore API — Auth, RBAC, Claims Workflow & Capstone Invariants", () => {
  it("rejects invalid login and enforces refresh token rotation + reuse revocation", async () => {
    const bad = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: SEED_USERS[0].email, password: "WrongPassword123" });
    expect(bad.status).toBe(401);

    const auth = await loginAs(SEED_USERS[0].email, SEED_USERS[0].password);
    const rotated = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: auth.refreshToken });
    expect(rotated.status).toBe(200);
    expect(rotated.body.accessToken).toBeTruthy();

    // Reuse of old refresh token must fail and revoke the token family
    const reuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: auth.refreshToken });
    expect(reuse.status).toBe(401);
  });

  it("enforces record-level authorization across policyholders and documents", async () => {
    const elena = await loginAs(SEED_USERS[0].email, SEED_USERS[0].password);
    const marcus = await loginAs(SEED_USERS[1].email, SEED_USERS[1].password);

    // Marcus cannot access Elena's policy
    const forbiddenPol = await request(app)
      .get("/api/v1/policies/44444444-4444-4444-8444-444444444401")
      .set("Authorization", `Bearer ${marcus.accessToken}`);
    expect(forbiddenPol.status).toBe(403);

    // Elena can access her own policy
    const okPol = await request(app)
      .get("/api/v1/policies/44444444-4444-4444-8444-444444444401")
      .set("Authorization", `Bearer ${elena.accessToken}`);
    expect(okPol.status).toBe(200);

    // Marcus cannot access Elena's claim
    const forbiddenClaim = await request(app)
      .get("/api/v1/claims/55555555-5555-4555-8555-555555555501")
      .set("Authorization", `Bearer ${marcus.accessToken}`);
    expect(forbiddenClaim.status).toBe(403);

    // Policyholder cannot settle claims or view audit logs
    const forbiddenAudit = await request(app)
      .get("/api/v1/audit")
      .set("Authorization", `Bearer ${elena.accessToken}`);
    expect(forbiddenAudit.status).toBe(403);
  });

  it("rejects claims on expired policies, out-of-window dates, and policy exclusions", async () => {
    const elena = await loginAs(SEED_USERS[0].email, SEED_USERS[0].password);
    const marcus = await loginAs(SEED_USERS[1].email, SEED_USERS[1].password);

    // Expired policy (POL-2025-0899 belongs to Marcus)
    const expiredClaim = await request(app)
      .post("/api/v1/claims")
      .set("Authorization", `Bearer ${marcus.accessToken}`)
      .send({
        policyId: "44444444-4444-4444-8444-444444444403",
        incidentDate: "2025-06-15",
        incidentType: "Hospitalization",
        incidentLocation: "Dallas, TX",
        description: "Emergency inpatient admission for appendicitis surgery.",
        claimedAmount: 3500,
        idempotencyKey: "test-expired-1",
      });
    expect(expiredClaim.status).toBe(422);
    expect(expiredClaim.body.error.code).toBe("CLAIM_INELIGIBLE");

    // Excluded peril on Elena's active Auto policy
    const excludedClaim = await request(app)
      .post("/api/v1/claims")
      .set("Authorization", `Bearer ${elena.accessToken}`)
      .send({
        policyId: "44444444-4444-4444-8444-444444444401",
        incidentDate: "2026-06-15",
        incidentType: "Track Collision",
        incidentLocation: "Circuit Raceway",
        description: "Front axle damaged during commercial racing competition.",
        claimedAmount: 6500,
        idempotencyKey: "test-excluded-1",
      });
    expect(excludedClaim.status).toBe(422);
    expect(excludedClaim.body.error.message).toContain("exclusion");
  });

  it("prevents duplicate claims, double approvals, and double settlements (capstone invariant)", async () => {
    const elena = await loginAs(SEED_USERS[0].email, SEED_USERS[0].password);
    const officer = await loginAs(SEED_USERS[4].email, SEED_USERS[4].password);
    const finance = await loginAs(SEED_USERS[5].email, SEED_USERS[5].password);

    // 1. Submit valid claim
    const submitRes = await request(app)
      .post("/api/v1/claims")
      .set("Authorization", `Bearer ${elena.accessToken}`)
      .send({
        policyId: "44444444-4444-4444-8444-444444444401",
        incidentDate: "2026-09-12",
        incidentType: "Side Mirror Impact",
        incidentLocation: "Austin, TX",
        description: "Parked vehicle struck by passing delivery van damaging left door and mirror.",
        claimedAmount: 2800,
        idempotencyKey: "idem-claim-unique-01",
      });
    expect(submitRes.status).toBe(201);
    const claimId = submitRes.body.data.id as string;

    // 2. Same idempotencyKey returns replay safely
    const replayRes = await request(app)
      .post("/api/v1/claims")
      .set("Authorization", `Bearer ${elena.accessToken}`)
      .send({
        policyId: "44444444-4444-4444-8444-444444444401",
        incidentDate: "2026-09-12",
        incidentType: "Side Mirror Impact",
        incidentLocation: "Austin, TX",
        description: "Parked vehicle struck by passing delivery van damaging left door and mirror.",
        claimedAmount: 2800,
        idempotencyKey: "idem-claim-unique-01",
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotentReplay).toBe(true);

    // 3. Different idempotencyKey but identical incident fingerprint is blocked
    const dupRes = await request(app)
      .post("/api/v1/claims")
      .set("Authorization", `Bearer ${elena.accessToken}`)
      .send({
        policyId: "44444444-4444-4444-8444-444444444401",
        incidentDate: "2026-09-12",
        incidentType: "Side Mirror Impact",
        incidentLocation: "Austin, TX",
        description: "Duplicate filing attempt for the same incident.",
        claimedAmount: 2800,
        idempotencyKey: "idem-claim-different-02",
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe("DUPLICATE_CLAIM");

    // 4. Upload evidence document
    const uploadRes = await request(app)
      .post("/api/v1/documents")
      .set("Authorization", `Bearer ${elena.accessToken}`)
      .field("claimId", claimId)
      .field("documentType", "PHOTO_EVIDENCE")
      .attach("file", Buffer.from("synthetic-photo-bytes"), {
        filename: "damage.png",
        contentType: "image/png",
      });
    expect(uploadRes.status).toBe(201);

    // 5. Completeness check + Approve claim
    const compRes = await request(app)
      .post(`/api/v1/claims/${claimId}/completeness`)
      .set("Authorization", `Bearer ${officer.accessToken}`)
      .send({ passed: true, notes: "Photo evidence verified against FNOL." });
    expect(compRes.status).toBe(200);

    const approveRes = await request(app)
      .post(`/api/v1/claims/${claimId}/assess`)
      .set("Authorization", `Bearer ${officer.accessToken}`)
      .send({
        decision: "APPROVE",
        approvedAmount: 1800,
        rationale: "Claimed $2,800 minus $1,000 deductible = $1,800 net payable.",
      });
    expect(approveRes.status).toBe(200);

    // 6. Second approval attempt MUST be blocked
    const doubleApprove = await request(app)
      .post(`/api/v1/claims/${claimId}/assess`)
      .set("Authorization", `Bearer ${officer.accessToken}`)
      .send({
        decision: "APPROVE",
        approvedAmount: 1800,
        rationale: "Attempting duplicate approval.",
      });
    expect(doubleApprove.status).toBe(409);
    expect(doubleApprove.body.error.code).toBe("CLAIM_ALREADY_DECIDED");

    // 7. Finance Officer settles claim payout
    const settleRes = await request(app)
      .post(`/api/v1/claims/${claimId}/settle`)
      .set("Authorization", `Bearer ${finance.accessToken}`)
      .send({ idempotencyKey: "settle-key-unique-1", paymentMethod: "ACH_SANDBOX" });
    expect(settleRes.status).toBe(201);
    expect(Number(settleRes.body.data.net_payout_amount)).toBe(1800);

    // 8. Second settlement with a DIFFERENT idempotency key MUST be blocked (cannot pay twice!)
    const doubleSettle = await request(app)
      .post(`/api/v1/claims/${claimId}/settle`)
      .set("Authorization", `Bearer ${finance.accessToken}`)
      .send({ idempotencyKey: "settle-key-different-2", paymentMethod: "ACH_SANDBOX" });
    expect(doubleSettle.status).toBe(409);
    expect(doubleSettle.body.error.code).toBe("CLAIM_ALREADY_SETTLED");
  });

  it("verifies webhook HMAC signature and immutable audit log protection", async () => {
    const payload = { eventId: "evt_test_001", eventType: "SETTLEMENT_PAID", amount: "1800.00" };
    const sig = signPaymentWebhook(JSON.stringify(payload));

    const badSig = await request(app)
      .post("/api/v1/webhooks/payment-sandbox")
      .set("x-insurecore-signature", "sha256=invalid")
      .send(payload);
    expect(badSig.status).toBe(401);

    const okSig = await request(app)
      .post("/api/v1/webhooks/payment-sandbox")
      .set("x-insurecore-signature", `sha256=${sig}`)
      .send(payload);
    expect(okSig.status).toBe(202);
    expect(okSig.body.deduplicated).toBe(false);

    const replaySig = await request(app)
      .post("/api/v1/webhooks/payment-sandbox")
      .set("x-insurecore-signature", `sha256=${sig}`)
      .send(payload);
    expect(replaySig.status).toBe(200);
    expect(replaySig.body.deduplicated).toBe(true);

    // Audit logs cannot be deleted or mutated
    await expect(db.query("DELETE FROM audit_logs")).rejects.toThrow(/immutable/);
  });
});
