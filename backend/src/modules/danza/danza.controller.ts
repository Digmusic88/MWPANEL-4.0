// backend/src/modules/danza/danza.controller.ts
import { BadRequestException, Controller, Get, Post, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';

class DanzaDaySelectionDto {
  @IsInt() @Min(1) @Max(7) weekday: number;
  @IsString() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime: string;
  @IsOptional() @IsString() room?: string;
}
class ReplaceDanzaAssignmentsDto {
  @IsUUID() enrollmentId: string;
  @IsUUID() groupId: string;
  @IsOptional() @IsUUID() originGroupId?: string | null;
  @IsArray() @ValidateNested({ each: true }) @Type(() => DanzaDaySelectionDto)
  days: DanzaDaySelectionDto[];
}

@Controller('secretaria/danza')
@UseGuards(SecretariaAuthGuard)
export class DanzaController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  // --- Task 5: Tier CRUD ---

  @Get('tiers')
  async tiers(@Query('groupId') groupId?: string) {
    if (groupId) {
      return this.ds.query(`SELECT id, group_id AS "groupId", days, amount FROM secretaria.danza_fee_tiers WHERE group_id=$1 ORDER BY days`, [groupId]);
    }
    return this.ds.query(`SELECT id, group_id AS "groupId", days, amount FROM secretaria.danza_fee_tiers WHERE group_id IS NULL ORDER BY days`);
  }

  @Post('tiers') @Roles('secretaria_admin','secretaria_staff','direccion')
  async setTier(@Body() b: { groupId?: string | null; days: number; amount: number }) {
    if (!b.days || b.days < 1) return { ok: false, error: 'Nº de días inválido' };
    if (b.amount == null || b.amount <= 0) return { ok: false, error: 'Importe inválido' };
    // upsert manual (índices parciales no admiten ON CONFLICT con NULL fácilmente)
    if (b.groupId) {
      await this.ds.query(`DELETE FROM secretaria.danza_fee_tiers WHERE group_id=$1 AND days=$2`, [b.groupId, b.days]);
      await this.ds.query(`INSERT INTO secretaria.danza_fee_tiers(group_id, days, amount) VALUES ($1,$2,$3)`, [b.groupId, b.days, b.amount]);
    } else {
      await this.ds.query(`DELETE FROM secretaria.danza_fee_tiers WHERE group_id IS NULL AND days=$1`, [b.days]);
      await this.ds.query(`INSERT INTO secretaria.danza_fee_tiers(group_id, days, amount) VALUES (NULL,$1,$2)`, [b.days, b.amount]);
    }
    return { ok: true };
  }

  @Delete('tiers/:id') @Roles('secretaria_admin','secretaria_staff','direccion')
  async delTier(@Param('id') id: string) {
    await this.ds.query(`DELETE FROM secretaria.danza_fee_tiers WHERE id=$1`, [id]);
    return { ok: true };
  }

  // --- Task 6: Board + assignments ---

  @Get('board') @Roles('secretaria_admin','secretaria_staff','direccion')
  async board(@Query('academicYearId') yearId: string) {
    const danzaSvc = await this.ds.query(`SELECT id FROM secretaria.services WHERE code='DANZA' LIMIT 1`);
    const svcId = danzaSvc[0]?.id;
    const groups = await this.ds.query(`
      SELECT g.id, g.name, g.room, g.color, g.bills_maillot AS "billsMaillot",
        COALESCE((SELECT json_agg(json_build_object('weekday', ss.weekday, 'startTime', to_char(ss.start_time,'HH24:MI'), 'room', ss.room) ORDER BY ss.weekday, ss.start_time)
                  FROM secretaria.schedule_slots ss WHERE ss.group_id=g.id), '[]'::json) AS schedule
      FROM secretaria.groups g JOIN secretaria.programs p ON p.id=g.program_id
      WHERE g.academic_year_id=$1 AND p.service_id=$2 ORDER BY g.sort_order, g.name`, [yearId, svcId]);
    const studentsRaw = await this.ds.query(`
      SELECT e.id AS "enrollmentId", e.student_id AS "studentId", e.status, e.notes AS comment,
        COALESCE(NULLIF(TRIM(COALESCE(st.first_name,'')||' '||COALESCE(st.last_name,'')),''), va.first_name||' '||va.last_name) AS "studentName",
        secretaria.fn_resolve_danza_monthly(e.id) AS monthly,
        secretaria.fn_resolve_danza_maillot(e.id) AS maillot,
        COALESCE((SELECT json_agg(json_build_object('id', da.id, 'groupId', da.group_id, 'weekday', da.weekday, 'startTime', to_char(da.start_time,'HH24:MI'), 'room', da.room) ORDER BY da.weekday, da.start_time)
                  FROM secretaria.danza_assignments da WHERE da.enrollment_id=e.id), '[]'::json) AS assignments,
        COALESCE((
          SELECT json_agg(json_build_object(
                   'id', ea.id,
                   'serviceId', sva.id,
                   'serviceName', sva.name,
                   'groupId', ea.group_id,
                   'groupName', ga.name,
                   'groupNames', COALESCE((
                     SELECT json_agg(group_row.name ORDER BY group_row.name)
                     FROM (
                       SELECT ge.name
                       FROM secretaria.groups ge
                       WHERE ge.id=ea.group_id
                       UNION
                       SELECT gap.name
                       FROM secretaria.apoyo_assignments aa
                       JOIN secretaria.groups gap ON gap.id=aa.group_id
                       WHERE aa.enrollment_id=ea.id
                       UNION
                       SELECT gda.name
                       FROM secretaria.danza_assignments da_active
                       JOIN secretaria.groups gda ON gda.id=da_active.group_id
                       WHERE da_active.enrollment_id=ea.id
                     ) group_row
                   ), '[]'::json),
                   'status', ea.status
                 ) ORDER BY sva.name, ga.name NULLS LAST, ea.id)
          FROM secretaria.enrollments ea
          JOIN secretaria.services sva ON sva.id=ea.service_id
          LEFT JOIN secretaria.groups ga ON ga.id=ea.group_id
          WHERE ea.student_id=st.id
            AND ea.academic_year_id=e.academic_year_id
            AND ea.status IN ('matriculado','preinscrito','lista_espera','pendiente')
        ), '[]'::json) AS "activeEnrollments"
      FROM secretaria.enrollments e
      JOIN secretaria.students st ON st.id=e.student_id
      LEFT JOIN secretaria.v_alumnos_escuela va ON va.mwpanel_student_id=st.mwpanel_student_id
      WHERE e.academic_year_id=$1 AND e.service_id=$2 AND e.status IN ('matriculado','preinscrito','lista_espera','pendiente')
      ORDER BY "studentName"`, [yearId, svcId]);
    const students = studentsRaw.map((s: any) => ({ ...s, totalDays: (s.assignments || []).length }));
    return { groups, students };
  }

  @Post('assign') @Roles('secretaria_admin','secretaria_staff','direccion')
  async assign(@Body() b: { enrollmentId: string; groupId: string; weekday: number; startTime: string; room?: string }) {
    const chk = await this.ds.query(`
      SELECT 1 FROM secretaria.enrollments e JOIN secretaria.services se ON se.id=e.service_id
      JOIN secretaria.groups g ON g.id=$2 JOIN secretaria.programs p ON p.id=g.program_id JOIN secretaria.services sg ON sg.id=p.service_id
      WHERE e.id=$1 AND se.code='DANZA' AND sg.code='DANZA'`, [b.enrollmentId, b.groupId]);
    if (chk.length === 0) return { ok: false, error: 'La matrícula o el grupo no son de Danza' };
    await this.ds.query(
      `INSERT INTO secretaria.danza_assignments(enrollment_id, group_id, weekday, start_time, room)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (enrollment_id, group_id, weekday, start_time) DO NOTHING`,
      [b.enrollmentId, b.groupId, b.weekday, b.startTime, b.room || null]);
    // mantener enrollments.group_id = grupo representativo (si está NULL)
    await this.ds.query(`UPDATE secretaria.enrollments SET group_id=$2 WHERE id=$1 AND group_id IS NULL`, [b.enrollmentId, b.groupId]);
    return { ok: true };
  }

  /** Sustituye de forma atómica todos los días elegidos en un grupo. */
  @Post('assignments/replace') @Roles('secretaria_admin','secretaria_staff','direccion')
  async replaceAssignments(@Body() b: ReplaceDanzaAssignmentsDto) {
    return this.ds.transaction(async manager => {
      const [scope] = await manager.query(`
        SELECT se.code AS "enrollmentService", sg.code AS "groupService"
        FROM secretaria.enrollments e
        JOIN secretaria.services se ON se.id=e.service_id
        JOIN secretaria.groups g ON g.id=$2
        JOIN secretaria.programs p ON p.id=g.program_id
        JOIN secretaria.services sg ON sg.id=p.service_id
        WHERE e.id=$1 AND e.academic_year_id=g.academic_year_id`,
        [b.enrollmentId, b.groupId]);
      if (!scope || scope.enrollmentService !== 'DANZA' || scope.groupService !== 'DANZA') {
        throw new BadRequestException('La matrícula y el grupo deben pertenecer a Danza y al mismo curso');
      }

      const schedule: Array<{ weekday: number; startTime: string; room?: string | null }> = await manager.query(`
        SELECT weekday, to_char(start_time,'HH24:MI') AS "startTime", room
        FROM secretaria.schedule_slots WHERE group_id=$1`, [b.groupId]);
      const allowed = new Map(schedule.map(slot => [`${Number(slot.weekday)}|${slot.startTime}`, slot]));
      const unique = new Set<string>();
      for (const day of b.days || []) {
        const key = `${Number(day.weekday)}|${day.startTime}`;
        if (!allowed.has(key)) {
          throw new BadRequestException(`El día ${day.weekday} ${day.startTime} no pertenece al horario del grupo`);
        }
        if (unique.has(key)) throw new BadRequestException('No se puede repetir el mismo día y hora');
        unique.add(key);
      }

      await manager.query(
        `DELETE FROM secretaria.danza_assignments WHERE enrollment_id=$1 AND group_id=$2`,
        [b.enrollmentId, b.groupId],
      );
      for (const day of b.days || []) {
        const scheduled = allowed.get(`${Number(day.weekday)}|${day.startTime}`)!;
        await manager.query(`
          INSERT INTO secretaria.danza_assignments(enrollment_id, group_id, weekday, start_time, room)
          VALUES ($1,$2,$3,$4,$5)`,
          [b.enrollmentId, b.groupId, day.weekday, day.startTime, day.room || scheduled.room || null]);
      }
      if (b.originGroupId && b.originGroupId !== b.groupId) {
        await manager.query(
          `DELETE FROM secretaria.danza_assignments WHERE enrollment_id=$1 AND group_id=$2`,
          [b.enrollmentId, b.originGroupId],
        );
      }
      await manager.query(`
        UPDATE secretaria.enrollments e
        SET group_id=(
          SELECT a.group_id FROM secretaria.danza_assignments a
          WHERE a.enrollment_id=e.id
          ORDER BY CASE WHEN a.group_id=$2 THEN 0 ELSE 1 END, a.weekday, a.start_time, a.id
          LIMIT 1
        )
        WHERE e.id=$1`, [b.enrollmentId, b.groupId]);
      return { ok: true, assignedDays: (b.days || []).length };
    });
  }

  @Delete('assignment/:id') @Roles('secretaria_admin','secretaria_staff','direccion')
  async delAssignment(@Param('id') id: string) {
    const rows = await this.ds.query(`DELETE FROM secretaria.danza_assignments WHERE id=$1 RETURNING enrollment_id`, [id]);
    const enr = rows[0]?.enrollment_id;
    if (enr) {
      const rest = await this.ds.query(`SELECT group_id FROM secretaria.danza_assignments WHERE enrollment_id=$1 LIMIT 1`, [enr]);
      await this.ds.query(`UPDATE secretaria.enrollments SET group_id=$2 WHERE id=$1`, [enr, rest[0]?.group_id || null]);
    }
    return { ok: true };
  }

  @Delete('assignments') @Roles('secretaria_admin','secretaria_staff','direccion')
  async delGroupAssignments(@Query('enrollmentId') enrollmentId: string, @Query('groupId') groupId: string) {
    await this.ds.query(`DELETE FROM secretaria.danza_assignments WHERE enrollment_id=$1 AND group_id=$2`, [enrollmentId, groupId]);
    const rest = await this.ds.query(`SELECT group_id FROM secretaria.danza_assignments WHERE enrollment_id=$1 LIMIT 1`, [enrollmentId]);
    await this.ds.query(`UPDATE secretaria.enrollments SET group_id=$2 WHERE id=$1`, [enrollmentId, rest[0]?.group_id || null]);
    return { ok: true };
  }
}
