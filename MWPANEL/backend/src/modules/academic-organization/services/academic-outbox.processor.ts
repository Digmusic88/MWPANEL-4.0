import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import {
  AcademicUpdatePayload,
  NotificationsGateway,
} from '../../communications/gateways/notifications.gateway';

interface PendingAcademicEvent {
  id: string;
  eventType: string;
  payload: {
    recipientUserIds?: string[];
    update?: AcademicUpdatePayload;
  };
}

@Injectable()
export class AcademicOutboxProcessor {
  private static readonly MAX_ATTEMPTS = 10;
  private readonly logger = new Logger(AcademicOutboxProcessor.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly gateway: NotificationsGateway
  ) {}

  // El polling es deliberadamente posterior al commit. SKIP LOCKED permite
  // varias réplicas sin entregar el mismo evento en paralelo.
  @Interval(3000)
  async flush(): Promise<void> {
    if (this.running || !this.dataSource.isInitialized) return;
    this.running = true;
    try {
      const events = await this.claim(50);
      for (const event of events) await this.deliver(event);
    } catch (error) {
      this.logger.error(
        'No se pudo procesar el outbox académico',
        error instanceof Error ? error.stack : undefined
      );
    } finally {
      this.running = false;
    }
  }

  private async claim(limit: number): Promise<PendingAcademicEvent[]> {
    return this.dataSource.transaction(async manager => {
      const rows = await manager.query(
        `SELECT id, "eventType", payload
         FROM academic_outbox_events
         WHERE (
           status IN ('pending', 'failed') AND "availableAt" <= now() AND attempts < $2
         ) OR (
           status = 'processing' AND "availableAt" <= now() AND attempts < $2
         )
         ORDER BY "createdAt"
         FOR UPDATE SKIP LOCKED
         LIMIT $1`,
        [limit, AcademicOutboxProcessor.MAX_ATTEMPTS]
      );
      if (!rows.length) return [];
      await manager.query(
        `UPDATE academic_outbox_events
         SET status = 'processing', attempts = attempts + 1,
             "availableAt" = now() + interval '5 minutes'
         WHERE id = ANY($1::uuid[])`,
        [rows.map(row => row.id)]
      );
      return rows;
    });
  }

  private async deliver(event: PendingAcademicEvent): Promise<void> {
    try {
      const userIds = [
        ...new Set((event.payload?.recipientUserIds || []).filter(Boolean)),
      ];
      if (userIds.length && event.payload?.update) {
        const notification = this.notificationText(event.payload.update);
        await this.dataSource.query(
          `INSERT INTO notifications
             (id, title, content, type, status, "userId", "relatedResourceId",
              "relatedResourceType", "actionUrl", "sourceEventId", "createdAt", "updatedAt")
           SELECT gen_random_uuid(), $3, $4, 'academic', 'unread', u.id, $5, $6,
                  CASE u.role::text
                    WHEN 'admin' THEN '/admin/academic-organization'
                    WHEN 'teacher' THEN '/teacher/groups'
                    WHEN 'student' THEN '/student/schedule'
                    WHEN 'family' THEN '/family/schedule'
                    ELSE '/'
                  END,
                  $1, now(), now()
           FROM users u
           WHERE u.id = ANY($2::uuid[]) AND u."isActive" = true
           ON CONFLICT ("sourceEventId", "userId")
             WHERE "sourceEventId" IS NOT NULL DO NOTHING`,
          [
            event.id,
            userIds,
            notification.title,
            notification.content,
            event.payload.update.entityId,
            event.payload.update.entityType,
          ]
        );
        this.gateway.sendAcademicUpdate(userIds, event.payload.update);
      }
      await this.dataSource.query(
        `UPDATE academic_outbox_events
         SET status = 'processed', "processedAt" = now(), "lastErrorCode" = NULL
         WHERE id = $1 AND status = 'processing'`,
        [event.id]
      );
    } catch (error) {
      const code =
        error instanceof Error
          ? error.name.slice(0, 80)
          : 'OUTBOX_DELIVERY_ERROR';
      await this.dataSource.query(
        `UPDATE academic_outbox_events
         SET status = CASE WHEN attempts >= $3 THEN 'dead_letter' ELSE 'failed' END,
             "lastErrorCode" = $2,
             "availableAt" = now() + LEAST(interval '1 hour', interval '15 seconds' * GREATEST(attempts, 1))
         WHERE id = $1`,
        [event.id, code, AcademicOutboxProcessor.MAX_ATTEMPTS]
      );
    }
  }

  private notificationText(update: AcademicUpdatePayload): {
    title: string;
    content: string;
  } {
    const titleByAction: Record<string, string> = {
      created: 'Nueva organización académica',
      added: 'Actualización de grupo',
      transferred: 'Cambio de grupo',
      approval_requested: 'Transferencia pendiente de revisión',
      source_approved: 'Transferencia aprobada parcialmente',
      rejected: 'Solicitud de transferencia resuelta',
      stale: 'Transferencia pendiente desactualizada',
      cancellation: 'Sesión cancelada',
      reschedule: 'Cambio de sesión',
      room_override: 'Cambio de aula',
      teacher_substitution: 'Cambio de profesorado',
      conflict_exception_approved: 'Excepción horaria autorizada',
      attendance_recorded: 'Asistencia de una sesión actualizada',
      calendar_entry_created: 'Calendario lectivo actualizado',
      calendar_entry_updated: 'Calendario lectivo actualizado',
      calendar_entry_archived: 'Calendario lectivo actualizado',
    };
    return {
      title: titleByAction[update.action] || 'Actualización académica',
      content:
        'Se ha actualizado información académica relacionada con su perfil. Consulte MW Panel para ver los detalles autorizados.',
    };
  }

  /**
   * El historial normativo está en academic_audit_logs. Aquí solo se retiran
   * deduplicadores vencidos y sobres del outbox ya entregados; las
   * notificaciones persistentes no se eliminan.
   */
  @Interval(60 * 60 * 1000)
  async cleanupDeliveredArtifacts(): Promise<void> {
    if (!this.dataSource.isInitialized) return;
    await this.dataSource.transaction(async manager => {
      await manager.query(
        `DELETE FROM academic_command_idempotency
          WHERE ctid IN (
            SELECT ctid FROM academic_command_idempotency
             WHERE status = 'completed' AND "expiresAt" < now()
             ORDER BY "expiresAt" LIMIT 1000
          )`
      );
      await manager.query(
        `DELETE FROM academic_outbox_events
          WHERE ctid IN (
            SELECT ctid FROM academic_outbox_events
             WHERE status = 'processed' AND "processedAt" < now() - interval '90 days'
             ORDER BY "processedAt" LIMIT 1000
          )`
      );
      await manager.query(
        `UPDATE academic_outbox_events
            SET status = 'dead_letter'
          WHERE status IN ('failed', 'processing') AND attempts >= $1`,
        [AcademicOutboxProcessor.MAX_ATTEMPTS]
      );
    });
  }
}
