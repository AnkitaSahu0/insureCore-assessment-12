import fs from "fs";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { db } from "../db/client.js";
import { AppError, authenticate } from "../middleware/auth.js";
import { recordAudit } from "../services/auditService.js";
import {
  resolveObjectFilePath,
  signDownloadToken,
  storeObjectFile,
  validateDocumentFile,
  verifyDownloadToken,
} from "../services/integrationsService.js";
import { enqueueJob } from "../services/queueService.js";

export const documentsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

documentsRouter.get("/", authenticate, async (req, res, next) => {
  try {
    const isSelfOnly = req.user!.role === "POLICYHOLDER";
    const rows = await db.query(
      `SELECT d.id, d.claim_id, d.policy_id, d.uploaded_by, d.document_type, d.original_filename,
              d.mime_type, d.size_bytes, d.checksum_sha256, d.scan_status, d.created_at,
              c.claim_number, pol.policy_number, u.full_name AS uploaded_by_name
       FROM claim_documents d
       LEFT JOIN claims c ON c.id = d.claim_id
       LEFT JOIN policies pol ON pol.id = COALESCE(d.policy_id, c.policy_id)
       JOIN users u ON u.id = d.uploaded_by
       ${isSelfOnly ? "WHERE d.uploaded_by = $1 OR c.claimant_id = $1 OR pol.policyholder_id = $1" : ""}
       ORDER BY d.created_at DESC`,
      isSelfOnly ? [req.user!.id] : []
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post("/", authenticate, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError(400, "FILE_REQUIRED", "Upload a file in the 'file' field.");
    }
    const body = z
      .object({
        claimId: z.string().uuid().optional(),
        policyId: z.string().uuid().optional(),
        documentType: z.enum([
          "POLICE_REPORT",
          "MEDICAL_BILL",
          "REPAIR_ESTIMATE",
          "PHOTO_EVIDENCE",
          "ID_PROOF",
          "POLICY_SCHEDULE",
          "APPEAL_BRIEF",
          "OTHER",
        ]),
      })
      .parse(req.body);

    if (!body.claimId && !body.policyId) {
      throw new AppError(400, "TARGET_REQUIRED", "Provide claimId or policyId.");
    }

    const validationError = validateDocumentFile(req.file.mimetype, req.file.size);
    if (validationError) {
      throw new AppError(400, "INVALID_FILE", validationError);
    }

    // Record-level authorization before saving file
    if (body.claimId) {
      const cRes = await db.query<{ claimant_id: string; policy_id: string }>(
        `SELECT claimant_id, policy_id FROM claims WHERE id = $1`,
        [body.claimId]
      );
      const claim = cRes.rows[0];
      if (!claim) throw new AppError(404, "CLAIM_NOT_FOUND", "Claim not found.");
      if (req.user!.role === "POLICYHOLDER" && claim.claimant_id !== req.user!.id) {
        throw new AppError(403, "FORBIDDEN", "Cannot upload documents to another user's claim.");
      }
      body.policyId = body.policyId || claim.policy_id;
    } else if (body.policyId) {
      const pRes = await db.query<{ policyholder_id: string }>(
        `SELECT policyholder_id FROM policies WHERE id = $1`,
        [body.policyId]
      );
      const pol = pRes.rows[0];
      if (!pol) throw new AppError(404, "POLICY_NOT_FOUND", "Policy not found.");
      if (req.user!.role === "POLICYHOLDER" && pol.policyholder_id !== req.user!.id) {
        throw new AppError(403, "FORBIDDEN", "Cannot upload documents to another user's policy.");
      }
    }

    const stored = storeObjectFile(req.file.buffer, req.file.originalname);

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO claim_documents
        (claim_id, policy_id, uploaded_by, document_type, original_filename, storage_key, mime_type, size_bytes, checksum_sha256, scan_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
       RETURNING id, claim_id, policy_id, document_type, original_filename, mime_type, size_bytes, checksum_sha256, scan_status, created_at`,
      [
        body.claimId ?? null,
        body.policyId ?? null,
        req.user!.id,
        body.documentType,
        req.file.originalname,
        stored.storageKey,
        req.file.mimetype,
        stored.sizeBytes,
        stored.checksumSha256,
      ]
    );
    const doc = inserted.rows[0];

    await enqueueJob({
      jobType: "DOCUMENT_SCAN",
      idempotencyKey: `doc-scan-${doc.id}`,
      payload: { documentId: doc.id, checksum: stored.checksumSha256 },
    });

    await recordAudit({
      requestId: req.requestId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "DOCUMENT_UPLOADED",
      entityType: "DOCUMENT",
      entityId: doc.id,
      afterState: { documentType: body.documentType, sizeBytes: stored.sizeBytes },
      ipAddress: req.ip,
    });

    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post("/:id/signed-url", authenticate, async (req, res, next) => {
  try {
    const docRes = await db.query<{
      id: string;
      uploaded_by: string;
      claimant_id: string | null;
      policyholder_id: string | null;
    }>(
      `SELECT d.id, d.uploaded_by, c.claimant_id, pol.policyholder_id
       FROM claim_documents d
       LEFT JOIN claims c ON c.id = d.claim_id
       LEFT JOIN policies pol ON pol.id = COALESCE(d.policy_id, c.policy_id)
       WHERE d.id = $1`,
      [req.params.id]
    );
    const doc = docRes.rows[0];
    if (!doc) throw new AppError(404, "DOCUMENT_NOT_FOUND", "Document not found.");

    if (
      req.user!.role === "POLICYHOLDER" &&
      doc.uploaded_by !== req.user!.id &&
      doc.claimant_id !== req.user!.id &&
      doc.policyholder_id !== req.user!.id
    ) {
      throw new AppError(403, "FORBIDDEN", "Access denied to this document.");
    }

    const token = signDownloadToken(doc.id, req.user!.id, 120);
    res.json({
      downloadUrl: `/api/v1/documents/${doc.id}/download?token=${encodeURIComponent(token)}&uid=${encodeURIComponent(req.user!.id)}`,
      expiresInSeconds: 120,
    });
  } catch (err) {
    next(err);
  }
});

documentsRouter.get("/:id/download", async (req, res, next) => {
  try {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const uid = typeof req.query.uid === "string" ? req.query.uid : "";

    let authorizedUserId = "";
    let userRole = "";

    if (token && uid) {
      if (!verifyDownloadToken(req.params.id, uid, token)) {
        throw new AppError(403, "INVALID_SIGNED_URL", "Signed download URL is invalid or expired.");
      }
      authorizedUserId = uid;
    } else {
      await new Promise<void>((resolve, reject) => {
        authenticate(req, res, (err) => (err ? reject(err) : resolve()));
      });
      authorizedUserId = req.user!.id;
      userRole = req.user!.role;
    }

    const docRes = await db.query<{
      id: string;
      original_filename: string;
      storage_key: string;
      mime_type: string;
      uploaded_by: string;
      claimant_id: string | null;
      policyholder_id: string | null;
    }>(
      `SELECT d.id, d.original_filename, d.storage_key, d.mime_type, d.uploaded_by, c.claimant_id, pol.policyholder_id
       FROM claim_documents d
       LEFT JOIN claims c ON c.id = d.claim_id
       LEFT JOIN policies pol ON pol.id = COALESCE(d.policy_id, c.policy_id)
       WHERE d.id = $1`,
      [req.params.id]
    );
    const doc = docRes.rows[0];
    if (!doc) throw new AppError(404, "DOCUMENT_NOT_FOUND", "Document not found.");

    if (
      userRole === "POLICYHOLDER" &&
      doc.uploaded_by !== authorizedUserId &&
      doc.claimant_id !== authorizedUserId &&
      doc.policyholder_id !== authorizedUserId
    ) {
      throw new AppError(403, "FORBIDDEN", "Access denied to this document.");
    }

    const filePath = resolveObjectFilePath(doc.storage_key);
    if (!fs.existsSync(filePath)) {
      throw new AppError(404, "OBJECT_MISSING", "Document blob missing from object storage.");
    }

    res.setHeader("content-type", doc.mime_type);
    res.setHeader("content-disposition", `attachment; filename="${doc.original_filename.replace(/"/g, "")}"`);
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});
