import type { DbExecutor } from "../db/client.js";
import { db } from "../db/client.js";

export interface AuditEntryInput {
  requestId: string;
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
}

export async function recordAudit(entry: AuditEntryInput, executor: DbExecutor = db) {
  await executor.query(
    `INSERT INTO audit_logs
      (request_id, actor_id, actor_role, action, entity_type, entity_id, before_state, after_state, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      entry.requestId,
      entry.actorId ?? null,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.beforeState !== undefined ? JSON.stringify(entry.beforeState) : null,
      entry.afterState !== undefined ? JSON.stringify(entry.afterState) : null,
      entry.ipAddress ?? null,
    ]
  );
}
