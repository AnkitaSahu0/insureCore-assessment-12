import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { db, closeDb, withTransaction } from "./client.js";
import { runMigrations } from "./migrate.js";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

export const SEED_USERS = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    email: "ananya.sharma@insurecore.in",
    fullName: "Ananya Sharma",
    phone: "+91-98201-44101",
    password: "Policy#2026!Ananya",
    role: "POLICYHOLDER",
    kycStatus: "VERIFIED",
    last4: "4821",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    email: "rohan.mehta@insurecore.in",
    fullName: "Rohan Mehta",
    phone: "+91-98201-44102",
    password: "Policy#2026!Rohan",
    role: "POLICYHOLDER",
    kycStatus: "VERIFIED",
    last4: "9034",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    email: "agent.kiran@insurecore.in",
    fullName: "Kiran Patel",
    phone: "+91-98201-44103",
    password: "Agent#2026!Kiran",
    role: "INSURANCE_AGENT",
    kycStatus: "VERIFIED",
    last4: "1120",
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    email: "uw.nadia@insurecore.in",
    fullName: "Nadia Khan",
    phone: "+91-98201-44104",
    password: "Underwrite#2026!Nadia",
    role: "UNDERWRITER",
    kycStatus: "VERIFIED",
    last4: "7741",
  },
  {
    id: "11111111-1111-4111-8111-111111111105",
    email: "claims.vikram@insurecore.in",
    fullName: "Vikram Iyer",
    phone: "+91-98201-44105",
    password: "Claims#2026!Vikram",
    role: "CLAIMS_OFFICER",
    kycStatus: "VERIFIED",
    last4: "3398",
  },
  {
    id: "11111111-1111-4111-8111-111111111106",
    email: "finance.priya@insurecore.in",
    fullName: "Priya Nair",
    phone: "+91-98201-44106",
    password: "Finance#2026!Priya",
    role: "FINANCE_OFFICER",
    kycStatus: "VERIFIED",
    last4: "6612",
  },
  {
    id: "11111111-1111-4111-8111-111111111107",
    email: "admin.arjun@insurecore.in",
    fullName: "Arjun Deshmukh",
    phone: "+91-98201-44199",
    password: "Admin#2026!InsureCore",
    role: "ADMINISTRATOR",
    kycStatus: "VERIFIED",
    last4: "0001",
  },
] as const;

export async function seedDatabase() {
  await runMigrations();

  const existing = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users");
  if (Number(existing.rows[0]?.count || 0) > 0) {
    logger.info("Database already seeded, skipping duplicate seed");
    return;
  }

  fs.mkdirSync(env.storageLocalDir, { recursive: true });

  await withTransaction(async (tx) => {
    for (const u of SEED_USERS) {
      const hash = await bcrypt.hash(u.password, 10);
      await tx.query(
        `INSERT INTO users (id, email, full_name, phone, password_hash, role, kyc_status, national_id_last4)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [u.id, u.email, u.fullName, u.phone, hash, u.role, u.kycStatus, u.last4]
      );
    }

    const products = [
      {
        id: "22222222-2222-4222-8222-222222222201",
        code: "AUTO-PRIME",
        name: "Motor Prime Comprehensive",
        category: "AUTO",
        description:
          "Zero-depreciation collision, monsoon flood protection, 24x7 roadside assistance, and third-party liability across India.",
        baseRate: "14.50",
        minCov: "100000.00",
        maxCov: "2500000.00",
        ded: "1000.00",
        exclusions: ["commercial racing", "intentional damage", "unlicensed driver", "dui"],
        evidence: ["POLICE_REPORT", "PHOTO_EVIDENCE", "REPAIR_ESTIMATE"],
      },
      {
        id: "22222222-2222-4222-8222-222222222202",
        code: "HOME-SHIELD",
        name: "GrihaRaksha Home Protection",
        category: "PROPERTY",
        description:
          "Dwelling structure, household contents, fire, monsoon waterlogging, and personal liability protection for Indian homes.",
        baseRate: "4.80",
        minCov: "500000.00",
        maxCov: "10000000.00",
        ded: "2500.00",
        exclusions: ["war or nuclear hazard", "intentional neglect", "earth movement"],
        evidence: ["PHOTO_EVIDENCE", "REPAIR_ESTIMATE"],
      },
      {
        id: "22222222-2222-4222-8222-222222222203",
        code: "HEALTH-PLUS",
        name: "AarogyaCare Health & Hospital",
        category: "HEALTH",
        description:
          "Cashless inpatient hospitalization, surgical procedures, diagnostic imaging, and emergency ambulance across network hospitals.",
        baseRate: "28.00",
        minCov: "300000.00",
        maxCov: "5000000.00",
        ded: "1000.00",
        exclusions: ["cosmetic elective surgery", "experimental unapproved therapy"],
        evidence: ["MEDICAL_BILL", "ID_PROOF"],
      },
      {
        id: "22222222-2222-4222-8222-222222222204",
        code: "COMM-GL",
        name: "VyaparShield Commercial Liability",
        category: "COMMERCIAL",
        description:
          "Third-party bodily injury, premises liability, product liability, and legal defense coverage for Indian enterprises.",
        baseRate: "11.25",
        minCov: "1000000.00",
        maxCov: "25000000.00",
        ded: "5000.00",
        exclusions: ["professional malpractice", "cyber ransom", "intentional fraud"],
        evidence: ["POLICE_REPORT", "OTHER"],
      },
      {
        id: "22222222-2222-4222-8222-222222222205",
        code: "LIFE-TERM",
        name: "JeevanHorizon Term Life",
        category: "LIFE",
        description:
          "Level-premium family term life coverage with critical illness rider and nominated beneficiary payout.",
        baseRate: "2.40",
        minCov: "1000000.00",
        maxCov: "20000000.00",
        ded: "0.00",
        exclusions: ["undisclosed material misrepresentation", "illegal act"],
        evidence: ["ID_PROOF", "MEDICAL_BILL"],
      },
    ];

    for (const p of products) {
      await tx.query(
        `INSERT INTO products
          (id, code, name, category, description, base_annual_rate, min_coverage, max_coverage, default_deductible, rule_version, exclusions, required_evidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '2026.1.0', $10::jsonb, $11::jsonb)`,
        [
          p.id,
          p.code,
          p.name,
          p.category,
          p.description,
          p.baseRate,
          p.minCov,
          p.maxCov,
          p.ded,
          JSON.stringify(p.exclusions),
          JSON.stringify(p.evidence),
        ]
      );

      await tx.query(
        `INSERT INTO coverage_rules
          (product_id, rule_version, risk_multipliers, deductible_options, waiting_period_days, is_current, approved_by)
         VALUES ($1, '2026.1.0', $2::jsonb, $3::jsonb, $4, TRUE, $5)`,
        [
          p.id,
          JSON.stringify({ tier1: 1.12, tier2: 1.0, tier3: 0.92 }),
          JSON.stringify([250, 500, 1000, 2500, 5000]),
          p.category === "HEALTH" ? 14 : 0,
          SEED_USERS[3].id,
        ]
      );
    }

    // Quotes
    const quote1Id = "33333333-3333-4333-8333-333333333301";
    const quote2Id = "33333333-3333-4333-8333-333333333302";
    const quote3Id = "33333333-3333-4333-8333-333333333303";

    await tx.query(
      `INSERT INTO quotes (id, quote_number, policyholder_id, agent_id, product_id, rule_version, coverage_amount, deductible_amount, calculated_premium, risk_band, risk_inputs, pricing_breakdown, status, valid_until)
       VALUES
       ($1, 'QT-2026-0001', $4, $6, $7, '2026.1.0', 500000.00, 1000.00, 6588.45, 'LOW', '{"age_band":"35_TO_54","prior_claims_count":0,"location_tier":"TIER_2"}'::jsonb, '{"base":"7250.00","admin_fee":"35.00","tax":"398.45"}'::jsonb, 'BOUND', '2026-12-31'),
       ($2, 'QT-2026-0002', $4, $6, $8, '2026.1.0', 2500000.00, 2500.00, 10132.40, 'STANDARD', '{"age_band":"35_TO_54","prior_claims_count":0,"location_tier":"TIER_2"}'::jsonb, '{"base":"12000.00","admin_fee":"35.00","tax":"617.40"}'::jsonb, 'BOUND', '2026-12-31'),
       ($3, 'QT-2026-0003', $5, $6, $9, '2026.1.0', 5000000.00, 5000.00, 56840.00, 'HIGH', '{"age_band":"35_TO_54","prior_claims_count":2,"location_tier":"TIER_1"}'::jsonb, '{"base":"56250.00","admin_fee":"35.00","tax":"3467.50"}'::jsonb, 'UNDERWRITING_REVIEW', '2027-03-31')`,
      [
        quote1Id,
        quote2Id,
        quote3Id,
        SEED_USERS[0].id,
        SEED_USERS[1].id,
        SEED_USERS[2].id,
        products[0].id,
        products[1].id,
        products[3].id,
      ]
    );

    // Policies
    const pol1Id = "44444444-4444-4444-8444-444444444401";
    const pol2Id = "44444444-4444-4444-8444-444444444402";
    const pol3Id = "44444444-4444-4444-8444-444444444403";

    await tx.query(
      `INSERT INTO policies (id, policy_number, quote_id, policyholder_id, agent_id, underwriter_id, product_id, rule_version, coverage_amount, deductible_amount, annual_premium, effective_date, expiry_date, status, exclusions)
       VALUES
       ($1, 'POL-2026-1001', $4, $6, $8, $9, $10, '2026.1.0', 500000.00, 1000.00, 6588.45, '2026-01-01', '2027-01-01', 'ACTIVE', '["commercial racing","intentional damage","unlicensed driver","dui"]'::jsonb),
       ($2, 'POL-2026-1002', $5, $6, $8, $9, $11, '2026.1.0', 2500000.00, 2500.00, 10132.40, '2026-02-01', '2027-02-01', 'ACTIVE', '["war or nuclear hazard","intentional neglect","earth movement"]'::jsonb),
       ($3, 'POL-2025-0899', NULL, $7, $8, $9, $12, '2026.1.0', 800000.00, 1000.00, 18450.00, '2025-01-01', '2026-01-01', 'EXPIRED', '["cosmetic elective surgery","experimental unapproved therapy"]'::jsonb)`,
      [
        pol1Id,
        pol2Id,
        pol3Id,
        quote1Id,
        quote2Id,
        SEED_USERS[0].id,
        SEED_USERS[1].id,
        SEED_USERS[2].id,
        SEED_USERS[3].id,
        products[0].id,
        products[1].id,
        products[2].id,
      ]
    );

    // Insured parties
    await tx.query(
      `INSERT INTO insured_parties (policy_id, full_name, relationship, date_of_birth, coverage_share_pct)
       VALUES
       ($1, 'Ananya Sharma', 'PRIMARY', '1990-05-14', 100.00),
       ($1, 'Siddharth Sharma', 'SPOUSE', '1988-09-22', 50.00),
       ($2, 'Ananya Sharma', 'PRIMARY', '1990-05-14', 100.00),
       ($3, 'Rohan Mehta', 'PRIMARY', '1986-11-03', 100.00)`,
      [pol1Id, pol2Id, pol3Id]
    );

    // Endorsement & Renewal
    await tx.query(
      `INSERT INTO endorsements (policy_id, requested_by, endorsement_type, reason, changes, premium_delta, status)
       VALUES ($1, $2, 'COVERAGE_CHANGE', 'Upgrade Motor IDV coverage ceiling from ₹5,00,000 to ₹7,50,000', '{"new_coverage":750000}'::jsonb, 1640.00, 'PENDING')`,
      [pol1Id, SEED_USERS[0].id]
    );

    await tx.query(
      `INSERT INTO renewals (policy_id, proposed_effective_date, proposed_expiry_date, proposed_premium, rule_version, eligibility_notes, status)
       VALUES ($1, '2027-01-01', '2028-01-01', 6820.50, '2026.2.0', 'No-claim bonus applied under 2026.2.0 tariff schedule.', 'OFFERED')`,
      [pol1Id]
    );

    // Claims
    const clm1Id = "55555555-5555-4555-8555-555555555501";
    const clm2Id = "55555555-5555-4555-8555-555555555502";
    const clm3Id = "55555555-5555-4555-8555-555555555503";

    await tx.query(
      `INSERT INTO claims (id, claim_number, policy_id, claimant_id, assigned_officer_id, incident_date, incident_type, incident_location, description, claimed_amount, approved_amount, deductible_applied, idempotency_key, incident_fingerprint, status, completeness_passed, eligibility_snapshot, anomaly_score, anomaly_flags)
       VALUES
       ($1, 'CLM-2026-0001', $4, $6, $7, '2026-04-12', 'Rear-End Collision', 'Bandra-Worli Sea Link, Mumbai, MH', 'Insured vehicle struck at toll plaza lane causing rear bumper and taillamp assembly damage.', 28500.00, 27500.00, 1000.00, 'seed-clm-1', 'fp-seed-1', 'SETTLED', TRUE, '{"eligible":true,"matched_exclusions":[]}'::jsonb, 0.00, '[]'::jsonb),
       ($2, 'CLM-2026-0002', $5, $6, $7, '2026-08-19', 'Monsoon Pipe Burst & Water Damage', 'Indiranagar 100ft Rd, Bengaluru, KA', 'Concealed plumbing line rupture damaged modular kitchen cabinetry and wooden flooring.', 92500.00, 90000.00, 2500.00, 'seed-clm-2', 'fp-seed-2', 'APPROVED', TRUE, '{"eligible":true,"matched_exclusions":[]}'::jsonb, 12.00, '[]'::jsonb),
       ($3, 'CLM-2026-0003', $4, $6, $7, '2026-10-03', 'Windshield & Hail Impact', 'Hinjewadi Phase 2, Pune, MH', 'Severe thunderstorm cracked front laminated windshield and dented bonnet panel.', 19800.00, NULL, 1000.00, 'seed-clm-3', 'fp-seed-3', 'UNDER_REVIEW', TRUE, '{"eligible":true,"matched_exclusions":[]}'::jsonb, 18.00, '["MULTIPLE_PRIOR_CLAIMS_ON_POLICY"]'::jsonb)`,
      [clm1Id, clm2Id, clm3Id, pol1Id, pol2Id, SEED_USERS[0].id, SEED_USERS[4].id]
    );

    // Create evidence files on disk
    const sampleDocName = "seed-police-report-0001.txt";
    const sampleDocContent =
      "INSURECORE EVIDENCE RECORD\nIncident: Rear-End Collision\nLocation: Bandra-Worli Sea Link, Mumbai, MH\nPolicy: POL-2026-1001\nClaim: CLM-2026-0001\n";
    fs.writeFileSync(path.join(env.storageLocalDir, sampleDocName), sampleDocContent, "utf8");
    const checksum = crypto.createHash("sha256").update(sampleDocContent).digest("hex");

    await tx.query(
      `INSERT INTO claim_documents (claim_id, policy_id, uploaded_by, document_type, original_filename, storage_key, mime_type, size_bytes, checksum_sha256, scan_status)
       VALUES
       ($1, $3, $5, 'POLICE_REPORT', 'mumbai_traffic_panchnama_2026.txt', $6, 'text/plain', $7, $8, 'VERIFIED'),
       ($2, $4, $5, 'REPAIR_ESTIMATE', 'bengaluru_civil_restoration_quote.txt', $9, 'text/plain', $7, $8, 'VERIFIED')`,
      [
        clm1Id,
        clm2Id,
        pol1Id,
        pol2Id,
        SEED_USERS[0].id,
        sampleDocName,
        Buffer.byteLength(sampleDocContent),
        checksum,
        "seed-estimate-0002.txt",
      ]
    );
    fs.writeFileSync(path.join(env.storageLocalDir, "seed-estimate-0002.txt"), sampleDocContent, "utf8");

    // Assessments
    await tx.query(
      `INSERT INTO claim_assessments (claim_id, assessor_id, decision, recommended_payout, rationale, exclusions_checked, effective_date_verified)
       VALUES
       ($1, $3, 'APPROVE', 27500.00, 'Mumbai traffic panchnama corroborates rear impact. Policy active and within IDV ceiling; ₹1,000 compulsory deductible applied.', TRUE, TRUE),
       ($2, $3, 'APPROVE', 90000.00, 'Sudden plumbing discharge covered under GrihaRaksha. Verified contractor estimate; ₹2,500 deductible subtracted.', TRUE, TRUE)`,
      [clm1Id, clm2Id, SEED_USERS[4].id]
    );

    // Settlement for Claim 1
    await tx.query(
      `INSERT INTO settlements (claim_id, policy_id, authorized_by, idempotency_key, gross_approved_amount, deductible_subtracted, net_payout_amount, payment_method, provider_reference, status, paid_at)
       VALUES ($1, $2, $3, 'seed-settle-clm-1', 28500.00, 1000.00, 27500.00, 'ACH_SANDBOX', 'NEFT-IC-20260418-0001', 'PAID', NOW())`,
      [clm1Id, pol1Id, SEED_USERS[5].id]
    );

    // Premium payment
    await tx.query(
      `INSERT INTO premium_payments (policy_id, payer_id, idempotency_key, amount, provider_reference, status)
       VALUES ($1, $2, 'seed-prem-pol-1', 6588.45, 'UPI-IC-20260101-0001', 'PAID')`,
      [pol1Id, SEED_USERS[0].id]
    );

    // Initial Audit Trail entries
    await tx.query(
      `INSERT INTO audit_logs (request_id, actor_id, actor_role, action, entity_type, entity_id, after_state, ip_address)
       VALUES
       ('req-ind-001', $1, 'UNDERWRITER', 'POLICY_BOUND', 'POLICY', $4, '{"policyNumber":"POL-2026-1001","status":"ACTIVE"}'::jsonb, '127.0.0.1'),
       ('req-ind-002', $2, 'CLAIMS_OFFICER', 'CLAIM_APPROVED', 'CLAIM', $5, '{"claimNumber":"CLM-2026-0001","approvedAmount":27500}'::jsonb, '127.0.0.1'),
       ('req-ind-003', $3, 'FINANCE_OFFICER', 'SETTLEMENT_PAID', 'SETTLEMENT', $5, '{"netPayoutAmount":27500,"providerReference":"NEFT-IC-20260418-0001"}'::jsonb, '127.0.0.1')`,
      [SEED_USERS[3].id, SEED_USERS[4].id, SEED_USERS[5].id, pol1Id, clm1Id]
    );
  });

  logger.info("Synthetic database seed completed successfully");
}

if (process.argv[1]?.includes("seed")) {
  seedDatabase()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error("Seed failed", { error: String(err) });
      await closeDb();
      process.exit(1);
    });
}
