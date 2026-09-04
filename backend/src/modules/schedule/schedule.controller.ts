import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsISO8601, IsString, IsOptional, IsUUID, IsInt, Matches, MaxLength, Min, Max } from 'class-validator';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';
import { isOnlyTeacher, teacherIdOf } from '../../common/teacher-scope';
import { VersionConflictException } from '../../common/optimistic-lock';
import { SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL } from './schedule-policy';
export { SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL } from './schedule-policy';

const SCHEDULE_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MIN_SLOT_DURATION_MINUTES = 15;
const MAX_SLOT_DURATION_MINUTES = 12 * 60;

export function scheduleTimeToMinutes(value: string): number {
  if (!SCHEDULE_TIME_PATTERN.test(String(value || ''))) return Number.NaN;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function assertValidScheduleInterval(startTime: string, endTime: string): void {
  const start = scheduleTimeToMinutes(startTime);
  const end = scheduleTimeToMinutes(endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new BadRequestException('Las horas deben usar el formato HH:mm');
  }
  if (end <= start) {
    throw new BadRequestException('La hora de fin debe ser posterior a la hora de inicio');
  }
  if (end - start < MIN_SLOT_DURATION_MINUTES) {
    throw new BadRequestException(`La clase debe durar al menos ${MIN_SLOT_DURATION_MINUTES} minutos`);
  }
  if (end - start > MAX_SLOT_DURATION_MINUTES) {
    throw new BadRequestException('La clase no puede durar más de 12 horas');
  }
}

export class SlotDto {
  @IsUUID() groupId: string;
  @IsInt() @Min(1) @Max(7) weekday: number; // 1=Lunes ... 7=Domingo
  @IsString() @Matches(SCHEDULE_TIME_PATTERN, { message: 'startTime debe usar el formato HH:mm' }) startTime: string;
  @IsString() @Matches(SCHEDULE_TIME_PATTERN, { message: 'endTime debe usar el formato HH:mm' }) endTime: string;
  @IsOptional() @IsString() @MaxLength(255) room?: string | null;
}

export class UpdateSlotDto {
  @IsOptional() @IsInt() @Min(1) @Max(7) weekday?: number;
  @IsOptional() @IsString() @Matches(SCHEDULE_TIME_PATTERN, { message: 'startTime debe usar el formato HH:mm' }) startTime?: string;
  @IsOptional() @IsString() @Matches(SCHEDULE_TIME_PATTERN, { message: 'endTime debe usar el formato HH:mm' }) endTime?: string;
  @IsOptional() @IsString() @MaxLength(255) room?: string | null;
  // Opcional para no romper integraciones antiguas. La SPA actual siempre lo envía.
  @IsOptional() @IsISO8601() expectedVersion?: string;
}

@Controller('secretaria/schedule')
@UseGuards(SecretariaAuthGuard)
export class ScheduleController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  // Franjas horarias del curso (con grupo/programa/servicio para pintar el horario)
  @Get()
  async list(@Req() req: any, @Query('academicYearId') yearId: string, @Query('groupId') groupId?: string) {
    // RGPD: un profesor solo ve los horarios de SUS grupos
    const teacherId = isOnlyTeacher(req.user)
      ? ((await teacherIdOf(this.ds, req.user.id)) || '00000000-0000-0000-0000-000000000000')
      : null;
    return this.ds.query(`
      SELECT ss.id, ss.group_id AS "groupId", ss.weekday, to_char(ss.start_time,'HH24:MI') AS "startTime",
             to_char(ss.end_time,'HH24:MI') AS "endTime", ss.room,
             g.name AS "groupName", g.academic_year_id AS "academicYearId", g.teacher_id AS "teacherId",
             t.full_name AS "teacherName", g.color AS "color",
             pr.name AS "programName", sv.name AS "serviceName", sv.color AS "serviceColor"
      FROM secretaria.schedule_slots ss
      JOIN secretaria.groups g ON g.id=ss.group_id
      LEFT JOIN secretaria.teachers t ON t.id=g.teacher_id
      LEFT JOIN secretaria.programs pr ON pr.id=g.program_id
      LEFT JOIN secretaria.services sv ON sv.id=pr.service_id
      WHERE ($1::uuid IS NULL OR g.academic_year_id=$1)
        AND ($2::uuid IS NULL OR ss.group_id=$2)
        AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM secretaria.v_group_all_teachers vgt WHERE vgt.group_id=g.id AND vgt.teacher_id=$3))
        AND sv.code <> 'ESCUELA'
      ORDER BY ss.weekday, ss.start_time`, [yearId || null, groupId || null, teacherId]);
  }

  // Rejilla por AULA (estilo Excel): aulas (columnas), franjas horarias y bloques de clase.
  @Get('grid') @Roles('secretaria_admin','secretaria_staff','direccion')
  async grid(@Query('academicYearId') yearId: string) {
    const yid = yearId || (await this.ds.query(`SELECT id FROM secretaria.academic_years WHERE is_active=true LIMIT 1`).then(r => r[0]?.id));
    const blocks = await this.ds.query(`
      SELECT ss.id, ss.group_id AS "groupId", ss.weekday, to_char(ss.start_time,'HH24:MI') AS start,
             to_char(ss.end_time,'HH24:MI') AS "end", COALESCE(ss.room, g.room) AS room,
             ss.updated_at AS version,
             g.name AS "groupName", t.id AS "teacherId", t.full_name AS "teacherName",
             g.color AS "color", sv.name AS "serviceName", sv.color AS "serviceColor", pr.name AS "programName"
      FROM secretaria.schedule_slots ss
      JOIN secretaria.groups g ON g.id=ss.group_id
      LEFT JOIN secretaria.programs pr ON pr.id=g.program_id
      LEFT JOIN secretaria.services sv ON sv.id=pr.service_id
      LEFT JOIN secretaria.teachers t ON t.id=g.teacher_id
      WHERE g.academic_year_id=$1 AND sv.code <> 'ESCUELA'
      ORDER BY ss.weekday, ss.start_time`, [yid]);
    const roomRows = await this.ds.query(`
      SELECT name FROM secretaria.rooms
      UNION
      SELECT DISTINCT COALESCE(ss.room, g.room)
        FROM secretaria.schedule_slots ss
        JOIN secretaria.groups g ON g.id=ss.group_id
        JOIN secretaria.programs pr ON pr.id=g.program_id
        JOIN secretaria.services sv ON sv.id=pr.service_id
       WHERE COALESCE(ss.room,g.room) IS NOT NULL AND sv.code <> 'ESCUELA'
      ORDER BY 1`);
    const rooms = roomRows.map((r: any) => r.name).filter(Boolean);
    return { rooms, blocks };
  }

  @Post() @Roles('secretaria_admin','secretaria_staff')
  async create(@Body() b: SlotDto) {
    assertValidScheduleInterval(b.startTime, b.endTime);
    const room = b.room?.trim() || null;

    return this.ds.transaction(async (manager) => {
      // Serializa dos altas simultáneas de la misma franja aunque todavía no
      // exista una fila que se pueda bloquear con FOR UPDATE.
      await manager.query(
        `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
        [`secretaria.schedule:${b.groupId}:${b.weekday}:${b.startTime}`],
      );
      const groups = await manager.query(
        `SELECT g.id, sv.code AS "serviceCode"
           FROM secretaria.groups g
           JOIN secretaria.programs pr ON pr.id=g.program_id
           JOIN secretaria.services sv ON sv.id=pr.service_id
          WHERE g.id=$1
          FOR UPDATE OF g`,
        [b.groupId],
      );
      if (!groups[0]) throw new NotFoundException('Grupo no encontrado');
      if (groups[0].serviceCode === 'ESCUELA') {
        throw new BadRequestException(SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      }

      // Evita duplicar: si el mismo grupo ya tiene franja ese día y hora, se
      // actualiza (aula/fin) en vez de crear otra.
      const duplicates = await manager.query(
        `SELECT id FROM secretaria.schedule_slots
          WHERE group_id=$1 AND weekday=$2 AND start_time=$3::time
          LIMIT 1 FOR UPDATE`,
        [b.groupId, b.weekday, b.startTime],
      );

      // Bloque y aula canónica del grupo cambian dentro de la misma transacción.
      if (room) {
        await manager.query(`UPDATE secretaria.groups SET room=$1 WHERE id=$2`, [room, b.groupId]);
      }
      if (duplicates[0]) {
        const updated = await manager.query(
          `UPDATE secretaria.schedule_slots
              SET end_time=$2::time, room=$3
            WHERE id=$1
            RETURNING id, updated_at AS version`,
          [duplicates[0].id, b.endTime, room],
        );
        return { ok: true, id: updated[0].id, version: updated[0].version, merged: true };
      }
      const inserted = await manager.query(
        `INSERT INTO secretaria.schedule_slots(group_id, weekday, start_time, end_time, room)
         VALUES ($1,$2,$3::time,$4::time,$5)
         RETURNING id, updated_at AS version`,
        [b.groupId, b.weekday, b.startTime, b.endTime, room],
      );
      return { ok: true, id: inserted[0].id, version: inserted[0].version };
    });
  }

  // Mover/editar un bloque (arrastrar en la rejilla): cambia día, hora y/o aula.
  @Patch(':id') @Roles('secretaria_admin','secretaria_staff')
  async move(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() b: UpdateSlotDto,
  ) {
    return this.ds.transaction(async (manager) => {
      const rows = await manager.query(
        `SELECT ss.group_id AS "groupId", ss.weekday,
                to_char(ss.start_time,'HH24:MI') AS "startTime",
                to_char(ss.end_time,'HH24:MI') AS "endTime",
                ss.room, ss.updated_at AS version, sv.code AS "serviceCode"
           FROM secretaria.schedule_slots ss
           JOIN secretaria.groups g ON g.id=ss.group_id
           JOIN secretaria.programs pr ON pr.id=g.program_id
           JOIN secretaria.services sv ON sv.id=pr.service_id
          WHERE ss.id=$1
          FOR UPDATE OF ss`,
        [id],
      );
      const current = rows[0];
      if (!current) throw new NotFoundException('Franja de horario no encontrada');
      if (current.serviceCode === 'ESCUELA') {
        throw new BadRequestException(SCHOOL_SCHEDULE_MANAGED_IN_MW_PANEL);
      }

      if (b.expectedVersion) {
        const expected = new Date(b.expectedVersion).getTime();
        const actual = new Date(current.version).getTime();
        if (!Number.isFinite(expected) || expected !== actual) {
          throw new VersionConflictException({
            id,
            version: current.version,
            weekday: current.weekday,
            start: current.startTime,
            end: current.endTime,
            room: current.room,
          });
        }
      }

      const weekday = b.weekday ?? Number(current.weekday);
      const startTime = b.startTime ?? current.startTime;
      const endTime = b.endTime ?? current.endTime;
      const room = b.room === undefined ? current.room : (b.room?.trim() || null);
      assertValidScheduleInterval(startTime, endTime);

      const hasChanges = b.weekday !== undefined || b.startTime !== undefined
        || b.endTime !== undefined || b.room !== undefined;
      if (!hasChanges) return { ok: true, version: current.version };

      const updated = await manager.query(
        `UPDATE secretaria.schedule_slots
            SET weekday=$2, start_time=$3::time, end_time=$4::time, room=$5
          WHERE id=$1
          RETURNING updated_at AS version`,
        [id, weekday, startTime, endTime, room],
      );

      // Sincroniza el aula del grupo en la misma transacción que el bloque.
      if (b.room !== undefined) {
        await manager.query(`UPDATE secretaria.groups SET room=$1 WHERE id=$2`, [room, current.groupId]);
      }
      return { ok: true, version: updated[0].version };
    });
  }

  @Delete(':id') @Roles('secretaria_admin','secretaria_staff')
  async remove(@Param('id') id: string) {
    await this.ds.query(`DELETE FROM secretaria.schedule_slots WHERE id=$1`, [id]);
    return { ok: true };
  }

  // Gestión de AULAS (columnas del horario)
  @Get('rooms') rooms() { return this.ds.query(`SELECT name FROM secretaria.rooms ORDER BY sort, name`); }
  @Post('rooms') @Roles('secretaria_admin','secretaria_staff')
  async addRoom(@Body() b: { name: string }) {
    if (!b.name?.trim()) return { ok: false, error: 'Nombre vacío' };
    await this.ds.query(`INSERT INTO secretaria.rooms(name, sort) VALUES ($1, COALESCE((SELECT max(sort)+1 FROM secretaria.rooms),0)) ON CONFLICT (name) DO NOTHING`, [b.name.trim()]);
    return { ok: true };
  }
  @Delete('rooms/:name') @Roles('secretaria_admin','secretaria_staff')
  async deleteRoom(@Param('name') name: string) {
    // Quita el aula de la lista; los bloques que la usaban quedan sin aula (room=NULL)
    await this.ds.query(`
      UPDATE secretaria.schedule_slots ss SET room=NULL
       FROM secretaria.groups g
       JOIN secretaria.programs pr ON pr.id=g.program_id
       JOIN secretaria.services sv ON sv.id=pr.service_id
      WHERE ss.group_id=g.id AND ss.room=$1 AND sv.code <> 'ESCUELA'`, [name]);
    await this.ds.query(`DELETE FROM secretaria.rooms WHERE name=$1`, [name]);
    return { ok: true };
  }
}
