import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  IsString,
  IsOptional,
  IsUUID,
  IsBoolean,
  IsInt,
  IsDateString,
  IsArray,
  ArrayUnique,
} from 'class-validator';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';

// Semilla genérica editable (decisión de diseño): el profe la renombra/borra/amplía.
const DEFAULT_SECTIONS = ['Contenido', 'Actividades', 'Deberes'];

class SectionDto {
  @IsUUID() subjectAssignmentId: string;
  @IsString() name: string;
}
class SectionPatchDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsInt() sortOrder?: number;
}
class EntryDto {
  @IsUUID() subjectAssignmentId: string;
  @IsUUID() sectionId: string;
  @IsDateString() date: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsBoolean() isDone?: boolean;
}
class SessionResourcesDto {
  @IsUUID() subjectAssignmentId: string;
  @IsDateString() date: string;
  @IsArray() @ArrayUnique() @IsUUID('4', { each: true }) resourceIds: string[];
}

@Controller('subject-notebook')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER)
export class SubjectNotebookController {
  constructor(
    @InjectDataSource() private ds: DataSource,
    @InjectRepository(SubjectAssignment)
    private assignmentRepo: Repository<SubjectAssignment>
  ) {}

  /** RGPD: el profesor solo opera sobre asignaciones de las que es titular (patrón subject-tasks). */
  private async assertOwns(
    user: any,
    subjectAssignmentId: string
  ): Promise<void> {
    const a = await this.assignmentRepo.findOne({
      where: { id: subjectAssignmentId, teacherId: user.teacherId } as any,
    });
    if (!a)
      throw new ForbiddenException(
        'No tienes acceso a esta asignación de materia'
      );
  }

  /** Valida fecha YYYY-MM-DD real → 400 en vez de 500 por cast SQL inválido (incluye 2026-13-45). */
  private assertDate(label: string, value: string): void {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        `Parámetro '${label}' inválido: se espera fecha YYYY-MM-DD`
      );
    }
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      throw new BadRequestException(
        `Parámetro '${label}' no es una fecha válida`
      );
    }
  }

  private async subjectIdForAssignment(
    subjectAssignmentId: string
  ): Promise<string> {
    const row = (
      await this.ds.query(
        `SELECT "subjectId" FROM subject_assignments WHERE id=$1`,
        [subjectAssignmentId]
      )
    )[0];
    if (!row)
      throw new BadRequestException('Asignación de materia no encontrada');
    return row.subjectId;
  }

  // ---- Recursos educativos enlazados a la sesión ----
  @Get('session-resources')
  async sessionResources(
    @Request() req,
    @Query('subjectAssignmentId', new ParseUUIDPipe())
    subjectAssignmentId: string,
    @Query('date') date: string
  ) {
    this.assertDate('date', date);
    await this.assertOwns(req.user, subjectAssignmentId);
    const subjectId = await this.subjectIdForAssignment(subjectAssignmentId);
    const available = await this.ds.query(
      `SELECT r.id, r.title, r.type, r.description,
              COALESCE(r."externalUrl", r."webViewLink", r."downloadLink") AS url,
              (lnk."resourceId" IS NOT NULL) AS linked
       FROM educational_resources r
       LEFT JOIN subject_notebook_resource_links lnk
         ON lnk."resourceId"=r.id AND lnk."subjectAssignmentId"=$1 AND lnk.date=$2::date
       WHERE r."authorId"=$3 AND r."subjectId"=$4 AND r."isActive"=true
       ORDER BY linked DESC, r."displayOrder", lower(r.title)`,
      [subjectAssignmentId, date, req.user.id, subjectId]
    );
    return {
      available,
      linked: available.filter((resource: any) => resource.linked),
    };
  }

  @Post('session-resources')
  async saveSessionResources(
    @Request() req,
    @Body() body: SessionResourcesDto
  ) {
    this.assertDate('date', body.date);
    await this.assertOwns(req.user, body.subjectAssignmentId);
    const subjectId = await this.subjectIdForAssignment(
      body.subjectAssignmentId
    );
    if (body.resourceIds.length) {
      const allowed = await this.ds.query(
        `SELECT id FROM educational_resources
         WHERE id = ANY($1::uuid[]) AND "authorId"=$2 AND "subjectId"=$3 AND "isActive"=true`,
        [body.resourceIds, req.user.id, subjectId]
      );
      if (allowed.length !== body.resourceIds.length) {
        throw new ForbiddenException(
          'Alguno de los recursos no pertenece a esta asignatura o profesor'
        );
      }
    }
    await this.ds.transaction(async manager => {
      await manager.query(
        `DELETE FROM subject_notebook_resource_links WHERE "subjectAssignmentId"=$1 AND date=$2::date`,
        [body.subjectAssignmentId, body.date]
      );
      for (const resourceId of body.resourceIds) {
        await manager.query(
          `INSERT INTO subject_notebook_resource_links("subjectAssignmentId",date,"resourceId","createdAt")
           VALUES ($1,$2::date,$3,now()) ON CONFLICT DO NOTHING`,
          [body.subjectAssignmentId, body.date, resourceId]
        );
      }
    });
    return { ok: true, linked: body.resourceIds.length };
  }

  /** Devuelve los apartados; si no hay, siembra el set genérico y los devuelve (idempotente). */
  private async ensureSections(subjectAssignmentId: string) {
    let secs = await this.ds.query(
      `SELECT id, name, "sortOrder" AS "sortOrder"
       FROM subject_notebook_sections WHERE "subjectAssignmentId"=$1 ORDER BY "sortOrder", name`,
      [subjectAssignmentId]
    );
    if (secs.length === 0) {
      for (let i = 0; i < DEFAULT_SECTIONS.length; i++) {
        // Idempotente y libre de carreras: el índice único (subjectAssignmentId, name)
        // respalda el ON CONFLICT, así que dos pestañas sembrando a la vez no duplican ni fallan.
        await this.ds.query(
          `INSERT INTO subject_notebook_sections("subjectAssignmentId", name, "sortOrder")
           VALUES ($1,$2,$3)
           ON CONFLICT ("subjectAssignmentId", name) DO NOTHING`,
          [subjectAssignmentId, DEFAULT_SECTIONS[i], i]
        );
      }
      secs = await this.ds.query(
        `SELECT id, name, "sortOrder" AS "sortOrder"
         FROM subject_notebook_sections WHERE "subjectAssignmentId"=$1 ORDER BY "sortOrder", name`,
        [subjectAssignmentId]
      );
    }
    return secs;
  }

  // ---- Asignaturas del profesor (picker "Por Asignatura") ----
  @Get('my-subjects')
  async mySubjects(@Request() req) {
    return this.ds.query(
      `SELECT sa.id AS "subjectAssignmentId",
              subj.name AS "subjectName",
              c.name AS "courseName",
              (SELECT string_agg(DISTINCT cg.name, ', ' ORDER BY cg.name)
               FROM subject_assignment_class_groups sacg
               JOIN class_groups cg ON cg.id = sacg."classGroupId"
               WHERE sacg."subjectAssignmentId" = sa.id) AS "groupName"
       FROM subject_assignments sa
       JOIN subjects subj ON subj.id = sa."subjectId"
       JOIN academic_years ay ON ay.id = sa."academicYearId"
       LEFT JOIN courses c ON c.id = subj."courseId"
       WHERE sa."teacherId"=$1
         AND ay."isCurrent"=true
         AND ay."isArchived"=false
       ORDER BY subj.name, c."order" NULLS LAST`,
      [req.user.teacherId]
    );
  }

  // ---- Apartados (editables) ----
  @Get('sections')
  async sections(
    @Request() req,
    @Query('subjectAssignmentId', new ParseUUIDPipe()) id: string
  ) {
    await this.assertOwns(req.user, id);
    return this.ensureSections(id);
  }

  @Post('sections')
  async addSection(@Request() req, @Body() b: SectionDto) {
    await this.assertOwns(req.user, b.subjectAssignmentId);
    const ord = (
      await this.ds.query(
        `SELECT COALESCE(MAX("sortOrder"),-1)+1 AS n FROM subject_notebook_sections WHERE "subjectAssignmentId"=$1`,
        [b.subjectAssignmentId]
      )
    )[0].n;
    // Idempotente ante nombre duplicado (índice único): en vez de 500, devuelve el existente.
    const r = await this.ds.query(
      `INSERT INTO subject_notebook_sections("subjectAssignmentId", name, "sortOrder") VALUES ($1,$2,$3)
       ON CONFLICT ("subjectAssignmentId", name) DO NOTHING RETURNING id`,
      [b.subjectAssignmentId, b.name, ord]
    );
    if (r[0]?.id) return { ok: true, id: r[0].id };
    const existing = await this.ds.query(
      `SELECT id FROM subject_notebook_sections WHERE "subjectAssignmentId"=$1 AND name=$2`,
      [b.subjectAssignmentId, b.name]
    );
    return { ok: true, id: existing[0]?.id, existed: true };
  }

  @Patch('sections/:id')
  async patchSection(
    @Request() req,
    @Param('id') id: string,
    @Body() b: SectionPatchDto
  ) {
    const row = (
      await this.ds.query(
        `SELECT "subjectAssignmentId" FROM subject_notebook_sections WHERE id=$1`,
        [id]
      )
    )[0];
    if (row) await this.assertOwns(req.user, row.subjectAssignmentId);
    // Renombrar a un nombre ya usado por otro apartado de la misma asignación → 400 (no 500 por índice único).
    if (row && b.name) {
      const clash = await this.ds.query(
        `SELECT 1 FROM subject_notebook_sections WHERE "subjectAssignmentId"=$1 AND name=$2 AND id<>$3`,
        [row.subjectAssignmentId, b.name, id]
      );
      if (clash[0])
        throw new BadRequestException('Ya existe un apartado con ese nombre');
    }
    await this.ds.query(
      `UPDATE subject_notebook_sections SET name=COALESCE($2,name), "sortOrder"=COALESCE($3,"sortOrder") WHERE id=$1`,
      [id, b.name ?? null, b.sortOrder ?? null]
    );
    return { ok: true };
  }

  @Delete('sections/:id')
  async delSection(@Request() req, @Param('id') id: string) {
    const row = (
      await this.ds.query(
        `SELECT "subjectAssignmentId" FROM subject_notebook_sections WHERE id=$1`,
        [id]
      )
    )[0];
    if (row) await this.assertOwns(req.user, row.subjectAssignmentId);
    await this.ds.query(`DELETE FROM subject_notebook_sections WHERE id=$1`, [
      id,
    ]);
    return { ok: true };
  }

  // ---- Contenido del plan (upsert por apartado + día) ----
  @Post('entry')
  async saveEntry(@Request() req, @Body() b: EntryDto) {
    await this.assertOwns(req.user, b.subjectAssignmentId);
    const owns = await this.ds.query(
      `SELECT 1 FROM subject_notebook_sections WHERE id=$1 AND "subjectAssignmentId"=$2`,
      [b.sectionId, b.subjectAssignmentId]
    );
    if (!owns[0])
      throw new ForbiddenException(
        'El apartado no pertenece a esta asignación'
      );
    await this.ds.query(
      `INSERT INTO subject_notebook_entries("subjectAssignmentId","sectionId",date,content,"isDone","updatedAt")
       VALUES ($1,$2,$3,$4,$5, now())
       ON CONFLICT ("sectionId", date) DO UPDATE SET content=$4, "isDone"=$5, "updatedAt"=now()`,
      [
        b.subjectAssignmentId,
        b.sectionId,
        b.date,
        b.content ?? null,
        b.isDone ?? false,
      ]
    );
    return { ok: true };
  }

  // ---- Vista POR DÍA: todas las clases del profesor ese día con apartados+plan ----
  @Get('day')
  async day(@Request() req, @Query('date') date: string) {
    this.assertDate('date', date);
    const classes = await this.ds.query(
      `SELECT sa.id AS "subjectAssignmentId", subj.name AS "subjectName",
              to_char(COALESCE(ss."startTime", ts."startTime"),'HH24:MI') AS "startTime",
              to_char(COALESCE(ss."endTime", ts."endTime"),'HH24:MI') AS "endTime",
              cr.name AS room
       FROM schedule_sessions ss
       JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
       JOIN subjects subj ON subj.id = sa."subjectId"
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       LEFT JOIN classrooms cr ON cr.id = ss."classroomId"
       WHERE sa."teacherId"=$1 AND ss."isActive"=true
         AND ss."dayOfWeek"::text::int = extract(isodow from $2::date)::int
         AND $2::date BETWEEN ss."startDate" AND ss."endDate"
         AND NOT EXISTS (SELECT 1 FROM academic_calendar ac WHERE ac.date = $2::date AND ac."affectsClasses" = true)
       ORDER BY COALESCE(ss."startTime", ts."startTime"), subj.name`,
      [req.user.teacherId, date]
    );
    const out: any[] = [];
    for (const c of classes) {
      const sections = await this.ensureSections(c.subjectAssignmentId);
      const ents = await this.ds.query(
        `SELECT "sectionId", content, "isDone" FROM subject_notebook_entries WHERE "subjectAssignmentId"=$1 AND date=$2`,
        [c.subjectAssignmentId, date]
      );
      const emap: any = {};
      ents.forEach((e: any) => {
        emap[e.sectionId] = { content: e.content, isDone: e.isDone };
      });
      out.push({ ...c, date, sections, entries: emap });
    }
    return out;
  }

  // ---- Vista CALENDARIO (semana o día): instancias de clase del profesor ----
  @Get('week')
  async week(
    @Request() req,
    @Query('from') from: string,
    @Query('to') to: string
  ) {
    this.assertDate('from', from);
    this.assertDate('to', to);
    const rows = await this.ds.query(
      `SELECT to_char(d,'YYYY-MM-DD') AS date, extract(isodow from d)::int AS weekday,
              sa.id AS "subjectAssignmentId", subj.name AS "subjectName",
              to_char(COALESCE(ss."startTime", ts."startTime"),'HH24:MI') AS "startTime",
              to_char(COALESCE(ss."endTime", ts."endTime"),'HH24:MI') AS "endTime",
              cr.name AS room
       FROM schedule_sessions ss
       JOIN subject_assignments sa ON sa.id = ss."subjectAssignmentId"
       JOIN subjects subj ON subj.id = sa."subjectId"
       LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
       LEFT JOIN classrooms cr ON cr.id = ss."classroomId"
       CROSS JOIN generate_series($1::date, $2::date, '1 day') d
       WHERE sa."teacherId"=$3 AND ss."isActive"=true
         AND ss."dayOfWeek"::text::int = extract(isodow from d)::int
         AND d::date BETWEEN ss."startDate" AND ss."endDate"
         AND NOT EXISTS (SELECT 1 FROM academic_calendar ac WHERE ac.date = d::date AND ac."affectsClasses" = true)
       ORDER BY d, COALESCE(ss."startTime", ts."startTime"), subj.name`,
      [from, to, req.user.teacherId]
    );
    const secCache: Record<string, any[]> = {};
    for (const r of rows) {
      if (!secCache[r.subjectAssignmentId])
        secCache[r.subjectAssignmentId] = await this.ensureSections(
          r.subjectAssignmentId
        );
      r.sections = secCache[r.subjectAssignmentId];
      const ents = await this.ds.query(
        `SELECT "sectionId", content, "isDone" FROM subject_notebook_entries WHERE "subjectAssignmentId"=$1 AND date=$2`,
        [r.subjectAssignmentId, r.date]
      );
      const emap: any = {};
      ents.forEach((e: any) => {
        emap[e.sectionId] = { content: e.content, isDone: e.isDone };
      });
      r.entries = emap;
      r.filledCount = Object.values(emap).filter(
        (e: any) => e.content && e.content.trim()
      ).length;
    }
    return rows;
  }

  // ---- Vista POR ASIGNATURA: apartados + días lectivos (si hay horario) + plan ----
  @Get('subject')
  async subjectView(
    @Request() req,
    @Query('subjectAssignmentId', new ParseUUIDPipe()) id: string,
    @Query('from') from?: string,
    @Query('to') to?: string
  ) {
    if (from) this.assertDate('from', from);
    if (to) this.assertDate('to', to);
    await this.assertOwns(req.user, id);
    const sections = await this.ensureSections(id);
    let days: any[] = [];
    if (from && to) {
      days = await this.ds.query(
        `SELECT to_char(d,'YYYY-MM-DD') AS date,
                to_char(COALESCE(ss."startTime", ts."startTime"),'HH24:MI') AS "startTime",
                to_char(COALESCE(ss."endTime", ts."endTime"),'HH24:MI') AS "endTime"
         FROM schedule_sessions ss
         LEFT JOIN time_slots ts ON ts.id = ss."timeSlotId"
         CROSS JOIN generate_series($2::date, $3::date, '1 day') d
         WHERE ss."subjectAssignmentId"=$1 AND ss."isActive"=true
           AND ss."dayOfWeek"::text::int = extract(isodow from d)::int
           AND d::date BETWEEN ss."startDate" AND ss."endDate"
           AND NOT EXISTS (SELECT 1 FROM academic_calendar ac WHERE ac.date = d::date AND ac."affectsClasses" = true)
         ORDER BY d, COALESCE(ss."startTime", ts."startTime")`,
        [id, from, to]
      );
    }
    const entries = await this.ds.query(
      from && to
        ? `SELECT to_char(date,'YYYY-MM-DD') AS date, "sectionId", content, "isDone"
           FROM subject_notebook_entries WHERE "subjectAssignmentId"=$1 AND date BETWEEN $2 AND $3`
        : `SELECT to_char(date,'YYYY-MM-DD') AS date, "sectionId", content, "isDone"
           FROM subject_notebook_entries WHERE "subjectAssignmentId"=$1`,
      from && to ? [id, from, to] : [id]
    );
    const emap: any = {};
    entries.forEach((e: any) => {
      emap[`${e.date}|${e.sectionId}`] = {
        content: e.content,
        isDone: e.isDone,
      };
    });
    return { sections, days, entries: emap };
  }

  // ---- Buscar: full-text español sobre el contenido del profesor ----
  @Get('search')
  async search(
    @Request() req,
    @Query('q') q?: string,
    @Query('limit') limit?: string
  ) {
    const query = (q || '').trim();
    if (!query) return [];
    const lim = Math.min(Math.max(parseInt(limit || '50', 10) || 50, 1), 100);
    return this.ds.query(
      `SELECT to_char(e.date,'YYYY-MM-DD') AS date, e."isDone" AS "isDone",
              sa.id AS "subjectAssignmentId", subj.name AS "subjectName",
              s.name AS "sectionName", e.content,
              ts_headline('spanish', e.content, websearch_to_tsquery('spanish', $1),
                'StartSel=[[HL]],StopSel=[[/HL]],MaxFragments=2,MaxWords=18,MinWords=5') AS snippet
       FROM subject_notebook_entries e
       JOIN subject_notebook_sections s ON s.id = e."sectionId"
       JOIN subject_assignments sa ON sa.id = e."subjectAssignmentId"
       JOIN subjects subj ON subj.id = sa."subjectId"
       WHERE to_tsvector('spanish', COALESCE(e.content,'')) @@ websearch_to_tsquery('spanish', $1)
         AND sa."teacherId"=$2
       ORDER BY e.date DESC
       LIMIT $3`,
      [query, req.user.teacherId, lim]
    );
  }
}
