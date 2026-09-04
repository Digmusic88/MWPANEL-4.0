import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import {
  ReconcileSecretariaTeachersDto,
  TeacherReplicationMode,
} from '../dto/reconcile-secretaria-teachers.dto';

export type TeacherReplicationState =
  | 'linked'
  | 'ready'
  | 'no_account'
  | 'inactive_local'
  | 'identity_missing'
  | 'user_inactive'
  | 'role_mismatch'
  | 'link_conflict';

export interface TeacherReplicationStatus {
  localTeacherId: string;
  mwPanelTeacherId: string | null;
  state: TeacherReplicationState;
  actionable: boolean;
  missingProfile: boolean;
  message: string;
}

export interface ReplicationResult {
  localTeacherId: string;
  mwPanelTeacherId: string;
  employeeNumber: string;
  outcome: 'created' | 'linked_existing' | 'already_linked';
  replayed?: boolean;
}

interface StatusRow {
  localTeacherId: string;
  localActive: boolean;
  userId: string | null;
  mwPanelTeacherId: string | null;
  userRole: string | null;
  userActive: boolean | null;
  profileId: string | null;
  teacherForUserId: string | null;
  linkedTeacherUserId: string | null;
}

@Injectable()
export class SecretariaTeacherReplicationService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getStatuses(includeInactive = false): Promise<TeacherReplicationStatus[]> {
    const rows: StatusRow[] = await this.dataSource.query(
      `SELECT st.id AS "localTeacherId",
              st.is_active AS "localActive",
              st.user_id AS "userId",
              st.mwpanel_teacher_id AS "mwPanelTeacherId",
              u.role::text AS "userRole",
              u."isActive" AS "userActive",
              up.id AS "profileId",
              user_teacher.id AS "teacherForUserId",
              linked_teacher."userId" AS "linkedTeacherUserId"
         FROM secretaria.teachers st
         LEFT JOIN public.users u ON u.id = st.user_id
         LEFT JOIN public.user_profiles up ON up."userId" = st.user_id
         LEFT JOIN public.teachers user_teacher ON user_teacher."userId" = st.user_id
         LEFT JOIN public.teachers linked_teacher ON linked_teacher.id = st.mwpanel_teacher_id
        WHERE ($1::boolean OR st.is_active)
        ORDER BY st.created_at, st.id`,
      [includeInactive],
    );

    return rows.map((row) => this.toStatus(row));
  }

  async preview(teacherIds: string[], correlationId?: string) {
    const requested = Array.from(new Set(teacherIds));
    const statuses = await this.getStatuses(true);
    const statusById = new Map(statuses.map((status) => [status.localTeacherId, status]));
    const items = requested.map((teacherId) =>
      statusById.get(teacherId) || {
        localTeacherId: teacherId,
        mwPanelTeacherId: null,
        state: 'identity_missing' as const,
        actionable: false,
        missingProfile: false,
        message: 'La ficha de Secretaría no existe.',
      },
    );

    return {
      dryRun: true,
      correlationId: correlationId || randomUUID(),
      total: items.length,
      actionable: items.filter((item) => item.actionable).length,
      alreadyLinked: items.filter((item) => item.state === 'linked').length,
      blocked: items.filter((item) => !item.actionable && item.state !== 'linked').length,
      items,
    };
  }

  async reconcile(dto: ReconcileSecretariaTeachersDto, actorUserId: string) {
    if (!actorUserId) {
      throw new ConflictException('No se pudo identificar al administrador responsable.');
    }

    const teacherIds = Array.from(new Set(dto.teacherIds));
    const correlationId = dto.correlationId || randomUUID();
    const mode = dto.mode || TeacherReplicationMode.MANUAL;

    if (dto.dryRun) {
      return this.preview(teacherIds, correlationId);
    }

    const items: Array<
      | ({ ok: true } & ReplicationResult)
      | { ok: false; localTeacherId: string; code: string; message: string }
    > = [];

    // Deliberately process one identity per transaction: a malformed historic
    // row cannot roll back valid identities in the same administrator batch.
    for (const teacherId of teacherIds) {
      try {
        const result = await this.reconcileOne(
          teacherId,
          actorUserId,
          correlationId,
          mode,
        );
        items.push({ ok: true, ...result });
      } catch (error: any) {
        const safeError = this.safeError(error);
        await this.auditFailure(
          teacherId,
          actorUserId,
          correlationId,
          mode,
          safeError.code,
        );
        items.push({
          ok: false,
          localTeacherId: teacherId,
          code: safeError.code,
          message: safeError.message,
        });
      }
    }

    return {
      dryRun: false,
      correlationId,
      total: items.length,
      succeeded: items.filter((item) => item.ok).length,
      failed: items.filter((item) => !item.ok).length,
      items,
    };
  }

  private async reconcileOne(
    localTeacherId: string,
    actorUserId: string,
    correlationId: string,
    mode: TeacherReplicationMode,
  ): Promise<ReplicationResult> {
    return this.dataSource.transaction('SERIALIZABLE', async (manager) => {
      const replay = await manager.query(
        `SELECT new_state AS "newState"
           FROM secretaria.teacher_replication_audit
          WHERE correlation_id=$1 AND secretaria_teacher_id=$2 AND result='succeeded'
          LIMIT 1`,
        [correlationId, localTeacherId],
      );
      if (replay[0]?.newState) {
        return { ...replay[0].newState, replayed: true } as ReplicationResult;
      }

      const localRows = await manager.query(
        `SELECT id, full_name AS "fullName", user_id AS "userId",
                mwpanel_teacher_id AS "mwPanelTeacherId", is_active AS "isActive"
           FROM secretaria.teachers
          WHERE id=$1
          FOR UPDATE`,
        [localTeacherId],
      );
      const local = localRows[0];
      if (!local) throw new NotFoundException('La ficha de profesor de Secretaría no existe.');
      if (!local.isActive) throw new ConflictException('La ficha de profesor está inactiva.');
      if (!local.userId) {
        throw new ConflictException('Primero debe vincularse una cuenta de acceso a este profesor.');
      }

      const userRows = await manager.query(
        `SELECT id, role::text AS role, "isActive" AS "isActive"
           FROM public.users
          WHERE id=$1
          FOR UPDATE`,
        [local.userId],
      );
      const user = userRows[0];
      if (!user) throw new ConflictException('La identidad enlazada ya no existe en MW Panel.');
      if (!user.isActive) throw new ConflictException('La cuenta enlazada está inactiva en MW Panel.');
      if (user.role !== 'teacher') {
        throw new ConflictException(
          'La cuenta enlazada no tiene rol de profesor en MW Panel; no se cambiará su rol automáticamente.',
        );
      }

      await this.ensureProfile(manager, user.id, local.fullName);

      const publicByUser = await manager.query(
        `SELECT id, "employeeNumber" AS "employeeNumber"
           FROM public.teachers
          WHERE "userId"=$1
          FOR UPDATE`,
        [user.id],
      );

      if (local.mwPanelTeacherId) {
        const linked = await manager.query(
          `SELECT id, "userId" AS "userId", "employeeNumber" AS "employeeNumber"
             FROM public.teachers
            WHERE id=$1
            FOR UPDATE`,
          [local.mwPanelTeacherId],
        );
        if (!linked[0] || linked[0].userId !== user.id) {
          throw new ConflictException(
            'El enlace existente apunta a otra identidad y requiere revisión manual.',
          );
        }
      }

      let result: ReplicationResult;
      if (publicByUser[0]) {
        const existing = publicByUser[0];
        if (local.mwPanelTeacherId && local.mwPanelTeacherId !== existing.id) {
          throw new ConflictException(
            'La cuenta y la ficha local apuntan a profesores distintos en MW Panel.',
          );
        }

        if (!local.mwPanelTeacherId) {
          await manager.query(
            `UPDATE secretaria.teachers SET mwpanel_teacher_id=$2 WHERE id=$1`,
            [localTeacherId, existing.id],
          );
        }
        result = {
          localTeacherId,
          mwPanelTeacherId: existing.id,
          employeeNumber: existing.employeeNumber,
          outcome: local.mwPanelTeacherId ? 'already_linked' : 'linked_existing',
        };
      } else {
        if (local.mwPanelTeacherId) {
          throw new ConflictException(
            'El enlace local no coincide con ninguna ficha docente de la cuenta.',
          );
        }

        const created = await this.createTeacherWithSafeEmployeeNumber(manager, user.id);
        await manager.query(
          `UPDATE secretaria.teachers SET mwpanel_teacher_id=$2 WHERE id=$1`,
          [localTeacherId, created.id],
        );
        result = {
          localTeacherId,
          mwPanelTeacherId: created.id,
          employeeNumber: created.employeeNumber,
          outcome: 'created',
        };
      }

      await manager.query(
        `INSERT INTO secretaria.teacher_replication_audit(
           correlation_id, actor_user_id, secretaria_teacher_id, mwpanel_teacher_id,
           action, mode, result, previous_state, new_state
         ) VALUES ($1,$2,$3,$4,'ensure_mwpanel_teacher',$5,'succeeded',$6::jsonb,$7::jsonb)`,
        [
          correlationId,
          actorUserId,
          localTeacherId,
          result.mwPanelTeacherId,
          mode,
          JSON.stringify({ mwPanelTeacherId: local.mwPanelTeacherId || null }),
          JSON.stringify(result),
        ],
      );

      return result;
    });
  }

  private async ensureProfile(
    manager: EntityManager,
    userId: string,
    localFullName: string,
  ): Promise<void> {
    const fullName = (localFullName || '').trim();
    if (!fullName) throw new ConflictException('La ficha local no tiene un nombre válido.');

    // The local source stores a single display name. Keeping it intact in
    // firstName avoids inventing a surname split that may be wrong for compound
    // Spanish names; administrators can refine the profile later.
    await manager.query(
      `INSERT INTO public.user_profiles(
         id, "firstName", "lastName", "userId", "createdAt", "updatedAt"
       ) VALUES (uuid_generate_v4(),$1,'',$2,now(),now())
       ON CONFLICT ("userId") DO NOTHING`,
      [fullName, userId],
    );
  }

  private async createTeacherWithSafeEmployeeNumber(
    manager: EntityManager,
    userId: string,
  ): Promise<{ id: string; employeeNumber: string }> {
    // Serializes only this small allocator, not the complete replication flow.
    // The public unique index remains the final integrity guarantee.
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext('mwpanel:teacher-employee-number'))`,
    );

    const timezone = process.env.SCHOOL_TIMEZONE || 'Europe/Madrid';
    const year = new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: timezone,
    }).format(new Date());
    const prefix = `EMP-${year}-`;
    const maxRows = await manager.query(
      `SELECT COALESCE(MAX(substring("employeeNumber" from $1)::integer),0)::integer AS "maxNumber"
         FROM public.teachers
        WHERE "employeeNumber" ~ $2`,
      [`^EMP-${year}-([0-9]+)$`, `^EMP-${year}-[0-9]+$`],
    );
    const next = Number(maxRows[0]?.maxNumber || 0) + 1;
    const employeeNumber = `${prefix}${String(next).padStart(4, '0')}`;
    const rows = await manager.query(
      `INSERT INTO public.teachers(
         id, "employeeNumber", specialties, "userId", "createdAt", "updatedAt"
       ) VALUES (uuid_generate_v4(),$1,NULL,$2,now(),now())
       RETURNING id, "employeeNumber" AS "employeeNumber"`,
      [employeeNumber, userId],
    );
    return rows[0];
  }

  private toStatus(row: StatusRow): TeacherReplicationStatus {
    const base = {
      localTeacherId: row.localTeacherId,
      mwPanelTeacherId: row.mwPanelTeacherId,
      missingProfile: !!row.userId && !row.profileId,
    };

    if (!row.localActive) {
      return { ...base, state: 'inactive_local', actionable: false, message: 'Ficha local inactiva.' };
    }
    if (!row.userId) {
      return { ...base, state: 'no_account', actionable: false, message: 'Sin cuenta de acceso vinculada.' };
    }
    if (row.userActive === null) {
      return { ...base, state: 'identity_missing', actionable: false, message: 'La identidad enlazada no existe.' };
    }
    if (!row.userActive) {
      return { ...base, state: 'user_inactive', actionable: false, message: 'Cuenta de MW Panel inactiva.' };
    }
    if (row.userRole !== 'teacher') {
      return { ...base, state: 'role_mismatch', actionable: false, message: 'La cuenta no tiene rol de profesor en MW Panel.' };
    }
    if (
      row.mwPanelTeacherId &&
      (!row.linkedTeacherUserId || row.linkedTeacherUserId !== row.userId)
    ) {
      return { ...base, state: 'link_conflict', actionable: false, message: 'El enlace apunta a otra identidad.' };
    }
    if (
      row.mwPanelTeacherId &&
      row.teacherForUserId &&
      row.mwPanelTeacherId !== row.teacherForUserId
    ) {
      return { ...base, state: 'link_conflict', actionable: false, message: 'Existen dos enlaces incompatibles.' };
    }
    if (row.mwPanelTeacherId && row.teacherForUserId === row.mwPanelTeacherId && row.profileId) {
      return { ...base, state: 'linked', actionable: false, message: 'Sincronizado con MW Panel.' };
    }
    return {
      ...base,
      state: 'ready',
      actionable: true,
      message: row.teacherForUserId
        ? 'La ficha de MW Panel existe y solo falta completar el enlace.'
        : 'Listo para crear la ficha docente en MW Panel.',
    };
  }

  private safeError(error: any): { code: string; message: string } {
    if (error instanceof NotFoundException) {
      return { code: 'NOT_FOUND', message: error.message };
    }
    if (error instanceof ConflictException) {
      return { code: 'CONFLICT', message: error.message };
    }
    if (error?.code === '40001' || error?.code === '40P01') {
      return {
        code: 'CONCURRENT_UPDATE',
        message: 'Otro cambio se realizó al mismo tiempo. La operación puede reintentarse con seguridad.',
      };
    }
    if (error?.code === '23505') {
      return {
        code: 'DUPLICATE_LINK',
        message: 'Otro proceso completó un enlace incompatible. Revisa el estado antes de reintentar.',
      };
    }
    return {
      code: 'INTERNAL_ERROR',
      message: 'No se pudo completar la réplica. No se aplicaron cambios parciales.',
    };
  }

  private async auditFailure(
    localTeacherId: string,
    actorUserId: string,
    correlationId: string,
    mode: TeacherReplicationMode,
    errorCode: string,
  ): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO secretaria.teacher_replication_audit(
           correlation_id, actor_user_id, secretaria_teacher_id,
           action, mode, result, error_code
         ) VALUES ($1,$2,$3,'ensure_mwpanel_teacher',$4,'failed',$5)`,
        [correlationId, actorUserId, localTeacherId, mode, errorCode],
      );
    } catch {
      // The API response remains privacy-safe even if the audit schema has not
      // yet been deployed. Deployment health checks will flag that mismatch.
    }
  }
}
