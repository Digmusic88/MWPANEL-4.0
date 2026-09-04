import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { academicDateOnly } from '../academic-date.util';
import { academicMutationRows } from '../academic-query-result.util';
import {
  ArchiveAcademicCalendarEntryDto,
  CreateAcademicCalendarEntryDto,
  UpdateAcademicCalendarEntryDto,
} from '../dto/academic-calendar.dto';
import { AuthenticatedAcademicActor } from '../academic-organization.types';
import { AcademicCommandSupportService } from './academic-command-support.service';

@Injectable()
export class AcademicCalendarService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly commands: AcademicCommandSupportService
  ) {}

  async list(actor: AuthenticatedAcademicActor, academicYearId: string) {
    this.assertReader(actor);
    const [items, totalRows] = await Promise.all([
      this.dataSource.query(
        `SELECT id, "academicYearId", date, type, name, description,
                "affectsClasses", "isActive", version, "createdAt", "updatedAt", "archivedAt"
           FROM academic_calendar
          WHERE "academicYearId" = $1
          ORDER BY date, name, id`,
        [academicYearId]
      ),
      this.dataSource.query(
        `SELECT count(*)::int AS total FROM academic_calendar WHERE "academicYearId" = $1`,
        [academicYearId]
      ),
    ]);
    return { items, total: Number(totalRows[0]?.total || 0) };
  }

  async create(
    actor: AuthenticatedAcademicActor,
    dto: CreateAcademicCalendarEntryDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(actor);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_academic_calendar_entry',
        idempotencyKey,
        dto
      );
      if (idempotency.replay) return idempotency.replay;
      await this.commands.lockResources(manager, [
        `academic-calendar:${dto.academicYearId}`,
      ]);
      await this.assertYearDate(manager, dto.academicYearId, dto.date);
      await this.assertNoDuplicate(
        manager,
        dto.academicYearId,
        dto.date,
        dto.type,
        dto.name,
        null
      );
      const rows = await manager.query(
        `INSERT INTO academic_calendar
           ("academicYearId", date, type, name, description, "affectsClasses",
            "isActive", version, "createdByUserId", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,true,1,$7,now(),now())
         RETURNING id, "academicYearId", date, type, name, description,
                   "affectsClasses", "isActive", version, "createdAt", "updatedAt"`,
        [
          dto.academicYearId,
          dto.date,
          dto.type,
          dto.name.trim(),
          dto.description?.trim() || null,
          dto.affectsClasses,
          actor.id,
        ]
      );
      const entry = rows[0];
      const correlationId = this.commands.newCorrelationId();
      await this.auditAndNotify(
        manager,
        actor,
        entry,
        'calendar_entry_created',
        dto.reason,
        null,
        correlationId
      );
      const response = { ...entry, correlationId };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  async update(
    actor: AuthenticatedAcademicActor,
    entryId: string,
    dto: UpdateAcademicCalendarEntryDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(actor);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'update_academic_calendar_entry',
        idempotencyKey,
        { entryId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const previous = await this.getForUpdate(manager, entryId);
      await this.commands.lockResources(manager, [
        `academic-calendar:${previous.academicYearId}`,
      ]);
      if (!previous.isActive)
        throw new ConflictException('El evento lectivo está archivado');
      if (Number(previous.version) !== dto.expectedVersion) {
        throw new ConflictException(
          'El calendario cambió; recargue antes de guardar'
        );
      }
      const next = {
        date: dto.date ?? academicDateOnly(previous.date),
        type: dto.type ?? previous.type,
        name: dto.name?.trim() ?? previous.name,
        description:
          dto.description === undefined
            ? previous.description
            : dto.description.trim() || null,
        affectsClasses: dto.affectsClasses ?? previous.affectsClasses,
      };
      await this.assertYearDate(manager, previous.academicYearId, next.date);
      await this.assertNoDuplicate(
        manager,
        previous.academicYearId,
        next.date,
        next.type,
        next.name,
        entryId
      );
      const rows = academicMutationRows<any>(
        await manager.query(
          `UPDATE academic_calendar
            SET date = $3, type = $4, name = $5, description = $6,
                "affectsClasses" = $7, version = version + 1, "updatedAt" = now()
          WHERE id = $1 AND version = $2 AND "isActive" = true
      RETURNING id, "academicYearId", date, type, name, description,
                "affectsClasses", "isActive", version, "createdAt", "updatedAt", "archivedAt"`,
          [
            entryId,
            dto.expectedVersion,
            next.date,
            next.type,
            next.name,
            next.description,
            next.affectsClasses,
          ]
        )
      );
      if (!rows[0])
        throw new ConflictException(
          'El calendario cambió; recargue antes de guardar'
        );
      const correlationId = this.commands.newCorrelationId();
      await this.auditAndNotify(
        manager,
        actor,
        rows[0],
        'calendar_entry_updated',
        dto.reason,
        previous,
        correlationId
      );
      const response = { ...rows[0], correlationId };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  async archive(
    actor: AuthenticatedAcademicActor,
    entryId: string,
    dto: ArchiveAcademicCalendarEntryDto,
    idempotencyKey: string
  ) {
    this.assertAdmin(actor);
    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'archive_academic_calendar_entry',
        idempotencyKey,
        { entryId, ...dto }
      );
      if (idempotency.replay) return idempotency.replay;
      const previous = await this.getForUpdate(manager, entryId);
      await this.commands.lockResources(manager, [
        `academic-calendar:${previous.academicYearId}`,
      ]);
      if (Number(previous.version) !== dto.expectedVersion) {
        throw new ConflictException(
          'El calendario cambió; recargue antes de archivar'
        );
      }
      if (!previous.isActive) {
        const response = {
          ...previous,
          correlationId: null,
          alreadyArchived: true,
        };
        await this.commands.completeIdempotent(manager, idempotency, response);
        return response;
      }
      const rows = academicMutationRows<any>(
        await manager.query(
          `UPDATE academic_calendar
            SET "isActive" = false, "archivedAt" = now(), "archivedByUserId" = $3,
                version = version + 1, "updatedAt" = now()
          WHERE id = $1 AND version = $2 AND "isActive" = true
      RETURNING id, "academicYearId", date, type, name, description,
                "affectsClasses", "isActive", version, "createdAt", "updatedAt", "archivedAt"`,
          [entryId, dto.expectedVersion, actor.id]
        )
      );
      if (!rows[0])
        throw new ConflictException(
          'El calendario cambió; recargue antes de archivar'
        );
      const correlationId = this.commands.newCorrelationId();
      await this.auditAndNotify(
        manager,
        actor,
        rows[0],
        'calendar_entry_archived',
        dto.reason,
        previous,
        correlationId
      );
      const response = { ...rows[0], correlationId };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private assertReader(actor: AuthenticatedAcademicActor): void {
    if (![UserRole.ADMIN, UserRole.TEACHER].includes(actor.role as UserRole)) {
      throw new ForbiddenException(
        'Este perfil no consulta la organización del calendario lectivo'
      );
    }
  }

  private assertAdmin(actor: AuthenticatedAcademicActor): void {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo administración gestiona el calendario lectivo'
      );
    }
  }

  private async getForUpdate(
    manager: EntityManager,
    entryId: string
  ): Promise<any> {
    const rows = await manager.query(
      `SELECT id, "academicYearId", date, type, name, description,
              "affectsClasses", "isActive", version, "createdAt", "updatedAt", "archivedAt"
         FROM academic_calendar WHERE id = $1 FOR UPDATE`,
      [entryId]
    );
    if (!rows[0])
      throw new NotFoundException(
        'Evento del calendario lectivo no encontrado'
      );
    return rows[0];
  }

  private async assertYearDate(
    manager: EntityManager,
    academicYearId: string,
    date: string
  ): Promise<void> {
    const rows = await manager.query(
      `SELECT id, "startDate", "endDate", "isArchived"
         FROM academic_years WHERE id = $1 FOR SHARE`,
      [academicYearId]
    );
    const year = rows[0];
    if (!year) throw new NotFoundException('Curso académico no encontrado');
    if (year.isArchived)
      throw new ConflictException('El curso académico está archivado');
    if (
      date < academicDateOnly(year.startDate) ||
      date > academicDateOnly(year.endDate)
    ) {
      throw new BadRequestException(
        'La fecha debe quedar dentro del curso académico'
      );
    }
  }

  private async assertNoDuplicate(
    manager: EntityManager,
    academicYearId: string,
    date: string,
    type: string,
    name: string,
    excludeId: string | null
  ): Promise<void> {
    const rows = await manager.query(
      `SELECT id FROM academic_calendar
        WHERE "academicYearId" = $1 AND date = $2::date AND type = $3
          AND lower(name) = lower($4) AND "isActive" = true
          AND ($5::uuid IS NULL OR id <> $5::uuid)
        LIMIT 1`,
      [academicYearId, date, type, name.trim(), excludeId]
    );
    if (rows[0])
      throw new ConflictException(
        'Ya existe ese evento lectivo activo en la fecha indicada'
      );
  }

  private async auditAndNotify(
    manager: EntityManager,
    actor: AuthenticatedAcademicActor,
    entry: any,
    action: string,
    reason: string,
    previous: any | null,
    correlationId: string
  ): Promise<void> {
    const value = (item: any) =>
      item
        ? {
            date: academicDateOnly(item.date),
            type: item.type,
            name: item.name,
            description: item.description || null,
            affectsClasses: Boolean(item.affectsClasses),
            isActive: Boolean(item.isActive),
            version: Number(item.version),
          }
        : null;
    await this.commands.appendAudit(manager, {
      entityType: 'academic_calendar',
      entityId: entry.id,
      action,
      actorUserId: actor.id,
      actorRole: actor.role,
      academicYearId: entry.academicYearId,
      reason,
      previousValue: value(previous),
      newValue: value(entry),
      effectiveAt: academicDateOnly(entry.date),
      correlationId,
      metadata: { sourceOfTruth: 'academic_calendar' },
    });
    const recipients = await this.recipientUserIds(
      manager,
      entry.academicYearId,
      actor.id
    );
    await this.commands.enqueue(manager, {
      aggregateType: 'academic_calendar',
      aggregateId: entry.id,
      eventType: `academic.calendar.${action}`,
      dedupeKey: `${correlationId}:academic_calendar:${action}`,
      payload: {
        recipientUserIds: recipients,
        update: {
          entityType: 'academic_calendar',
          entityId: entry.id,
          action,
          version: Number(entry.version),
          effectiveAt: academicDateOnly(entry.date),
          correlationId,
        },
      },
    });
  }

  private async recipientUserIds(
    manager: EntityManager,
    academicYearId: string,
    actorUserId: string
  ): Promise<string[]> {
    const rows = await manager.query(
      `SELECT DISTINCT recipient_id AS id
         FROM (
           SELECT $2::uuid AS recipient_id
           UNION ALL
           SELECT teacher."userId"
             FROM teaching_assignments assignment
             JOIN teachers teacher ON teacher.id = assignment."teacherId"
            WHERE assignment."academicYearId" = $1 AND assignment.status <> 'archived'
           UNION ALL
           SELECT student."userId"
             FROM subject_group_memberships membership
             JOIN students student ON student.id = membership."studentId"
            WHERE membership."academicYearId" = $1 AND membership.status = 'active'
           UNION ALL
           SELECT family."primaryContactId"
             FROM subject_group_memberships membership
             JOIN family_students fs ON fs."studentId" = membership."studentId"
             JOIN families family ON family.id = fs."familyId"
            WHERE membership."academicYearId" = $1 AND membership.status = 'active'
           UNION ALL
           SELECT family."secondaryContactId"
             FROM subject_group_memberships membership
             JOIN family_students fs ON fs."studentId" = membership."studentId"
             JOIN families family ON family.id = fs."familyId"
            WHERE membership."academicYearId" = $1 AND membership.status = 'active'
         ) recipients
         JOIN users active_user ON active_user.id = recipient_id AND active_user."isActive" = true
        WHERE recipient_id IS NOT NULL`,
      [academicYearId, actorUserId]
    );
    return rows.map(row => row.id);
  }
}
