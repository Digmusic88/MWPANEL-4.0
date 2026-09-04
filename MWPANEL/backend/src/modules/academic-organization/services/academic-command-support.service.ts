import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { EntityManager } from 'typeorm';

export interface IdempotencyState<T = unknown> {
  id: string;
  requestHash: string;
  replay?: T;
}

export interface AcademicAuditChange {
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string;
  actorRole: string;
  academicYearId?: string | null;
  reason: string;
  previousValue?: unknown;
  newValue?: unknown;
  effectiveAt?: string | null;
  correlationId: string;
  result?: 'success' | 'rejected' | 'failed' | 'pending_approval';
  origin?: string;
  studentId?: string | null;
  subjectAssignmentId?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface AcademicOutboxChange {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  dedupeKey: string;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce((result, key) => {
        result[key] = stableValue((value as Record<string, unknown>)[key]);
        return result;
      }, {} as Record<string, unknown>);
  }
  return value;
}

export function hashAcademicPayload(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(stableValue(value)))
    .digest('hex');
}

export function normalizeAcademicReason(value: unknown): string {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (reason.length < 10 || reason.length > 1000) {
    throw new BadRequestException(
      'La operación necesita un motivo de 10 a 1000 caracteres'
    );
  }
  return reason;
}

@Injectable()
export class AcademicCommandSupportService {
  newCorrelationId(): string {
    return randomUUID();
  }

  async lockResources(
    manager: EntityManager,
    resources: string[]
  ): Promise<void> {
    const ordered = [...new Set(resources.filter(Boolean))].sort();
    for (const resource of ordered) {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `academic:${resource}`,
      ]);
    }
  }

  async beginIdempotent<T>(
    manager: EntityManager,
    actorUserId: string,
    command: string,
    idempotencyKey: string,
    request: unknown
  ): Promise<IdempotencyState<T>> {
    if (
      !idempotencyKey ||
      idempotencyKey.length < 8 ||
      idempotencyKey.length > 120
    ) {
      throw new ConflictException(
        'La operación necesita una clave de idempotencia válida'
      );
    }
    const requestHash = hashAcademicPayload(request);
    const inserted = await manager.query(
      `INSERT INTO academic_command_idempotency
         ("actorUserId", command, "idempotencyKey", "requestHash")
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ("actorUserId", command, "idempotencyKey") DO NOTHING
       RETURNING id`,
      [actorUserId, command, idempotencyKey, requestHash]
    );
    if (inserted[0]?.id) return { id: inserted[0].id, requestHash };

    const rows = await manager.query(
      `SELECT id, "requestHash", status, response
       FROM academic_command_idempotency
       WHERE "actorUserId" = $1 AND command = $2 AND "idempotencyKey" = $3
       FOR UPDATE`,
      [actorUserId, command, idempotencyKey]
    );
    const existing = rows[0];
    if (!existing || existing.requestHash !== requestHash) {
      throw new ConflictException(
        'La clave de idempotencia ya se utilizó con otros datos'
      );
    }
    if (existing.status === 'completed') {
      return { id: existing.id, requestHash, replay: existing.response as T };
    }
    throw new ConflictException('La misma operación continúa procesándose');
  }

  async completeIdempotent(
    manager: EntityManager,
    state: IdempotencyState,
    response: unknown
  ): Promise<void> {
    await manager.query(
      `UPDATE academic_command_idempotency
       SET status = 'completed', response = $2::jsonb, "completedAt" = now()
       WHERE id = $1`,
      [state.id, JSON.stringify(response)]
    );
  }

  async appendAudit(
    manager: EntityManager,
    change: AcademicAuditChange
  ): Promise<string> {
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext('mw_academic_audit_chain'))`
    );
    const previousRows = await manager.query(
      `SELECT hash FROM academic_audit_logs ORDER BY sequence DESC LIMIT 1`
    );
    const previousHash = previousRows[0]?.hash || null;
    const createdAt = new Date();
    // Debe conservar exactamente la forma usada por EvaluationGovernanceService
    // para que la cadena existente continúe siendo verificable.
    const normalized = {
      entityType: change.entityType,
      entityId: change.entityId,
      action: change.action,
      actorUserId: change.actorUserId || null,
      academicYearId: change.academicYearId || null,
      evaluationPeriodId: null,
      reason: change.reason.trim(),
      previousValue: change.previousValue ?? null,
      newValue: change.newValue ?? null,
    };
    const payload = JSON.stringify({
      ...normalized,
      previousHash,
      createdAt: createdAt.toISOString(),
    });
    const hash = createHash('sha256').update(payload).digest('hex');
    const inserted = await manager.query(
      `INSERT INTO academic_audit_logs
         ("entityType", "entityId", action, "actorUserId", "academicYearId",
          "evaluationPeriodId", reason, "previousValue", "newValue",
          "previousHash", hash, "createdAt")
       VALUES ($1,$2,$3,$4,$5,NULL,$6,$7::jsonb,$8::jsonb,$9,$10,$11)
       RETURNING id`,
      [
        normalized.entityType,
        normalized.entityId,
        normalized.action,
        normalized.actorUserId,
        normalized.academicYearId,
        normalized.reason,
        JSON.stringify(normalized.previousValue),
        JSON.stringify(normalized.newValue),
        previousHash,
        hash,
        createdAt,
      ]
    );
    const auditLogId = inserted[0].id;
    await manager.query(
      `INSERT INTO academic_audit_contexts
         ("auditLogId", "actorRole", "effectiveAt", "correlationId", result,
          origin, "studentId", "subjectAssignmentId", metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [
        auditLogId,
        change.actorRole || null,
        change.effectiveAt || null,
        change.correlationId,
        change.result || 'success',
        change.origin || 'mw_panel',
        change.studentId || null,
        change.subjectAssignmentId || null,
        JSON.stringify(change.metadata || null),
      ]
    );
    return auditLogId;
  }

  async enqueue(
    manager: EntityManager,
    change: AcademicOutboxChange
  ): Promise<string> {
    const rows = await manager.query(
      `INSERT INTO academic_outbox_events
         ("aggregateType", "aggregateId", "eventType", payload, "dedupeKey")
       VALUES ($1,$2,$3,$4::jsonb,$5)
       ON CONFLICT ("dedupeKey") DO UPDATE SET "dedupeKey" = EXCLUDED."dedupeKey"
       RETURNING id`,
      [
        change.aggregateType,
        change.aggregateId,
        change.eventType,
        JSON.stringify(change.payload),
        change.dedupeKey,
      ]
    );
    return rows[0].id;
  }
}
