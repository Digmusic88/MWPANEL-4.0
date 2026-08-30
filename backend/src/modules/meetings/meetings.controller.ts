import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { ArrayUnique, IsArray, IsString, IsOptional, IsDateString, IsIn, IsUUID, IsBoolean, Matches } from 'class-validator';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';

const PRIORITIES = ['low', 'medium', 'high'];

class SheetDto {
  @IsString() title: string;
  @IsDateString() meetingDate: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class ItemDto {
  @IsString() @Matches(/\S/, { message: 'El título no puede estar vacío' }) itemTitle: string;
  @IsOptional() @IsString() itemDescription?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsIn(PRIORITIES) priority?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID('all', { each: true }) assigneeTeacherIds?: string[];
  // Compatibilidad temporal con clientes anteriores que enviaban un único responsable.
  @IsOptional() @IsUUID() assigneeTeacherId?: string;
  @IsOptional() @IsBoolean() isCompleted?: boolean;
}

class UpdateItemDto {
  @IsOptional() @IsString() @Matches(/\S/, { message: 'El título no puede estar vacío' }) itemTitle?: string;
  @IsOptional() @IsString() itemDescription?: string | null;
  @IsOptional() @IsDateString() dueDate?: string | null;
  @IsOptional() @IsIn(PRIORITIES) priority?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID('all', { each: true }) assigneeTeacherIds?: string[];
  @IsOptional() @IsUUID() assigneeTeacherId?: string | null;
  @IsOptional() @IsBoolean() isCompleted?: boolean;
}

type AssigneePayload = {
  assigneeTeacherIds?: string[];
  assigneeTeacherId?: string | null;
};

export function assigneeIdsFrom(body: AssigneePayload): string[] | undefined {
  if (body.assigneeTeacherIds !== undefined) return [...new Set(body.assigneeTeacherIds)];
  if (body.assigneeTeacherId !== undefined) return body.assigneeTeacherId ? [body.assigneeTeacherId] : [];
  return undefined;
}

// Reuniones de profesores (hojas de coordinación): reunión con orden del día marcable y % de progreso.
@Controller('secretaria/meetings')
@UseGuards(SecretariaAuthGuard)
export class MeetingsController {
  constructor(@InjectDataSource() private ds: DataSource) {}

  // Lista de reuniones con recuento de ítems y progreso
  @Get()
  list() {
    return this.ds.query(`
      SELECT s.id, s.title, to_char(s.meeting_date,'YYYY-MM-DD') AS "meetingDate", s.description, s.is_active AS "isActive",
             COUNT(i.id)::int AS "totalItems",
             COUNT(i.id) FILTER (WHERE i.is_completed)::int AS "doneItems",
             CASE WHEN COUNT(i.id)=0 THEN 0 ELSE ROUND(COUNT(i.id) FILTER (WHERE i.is_completed)::numeric / COUNT(i.id) * 100)::int END AS "progress"
      FROM secretaria.meeting_sheets s
      LEFT JOIN secretaria.meeting_items i ON i.sheet_id=s.id
      GROUP BY s.id ORDER BY s.meeting_date DESC, s.created_at DESC`);
  }

  // Detalle: reunión + ítems del orden del día
  @Get(':id')
  async detail(@Param('id') id: string) {
    const sheet = (await this.ds.query(`
      SELECT id, title, to_char(meeting_date,'YYYY-MM-DD') AS "meetingDate", description, is_active AS "isActive"
      FROM secretaria.meeting_sheets WHERE id=$1`, [id]))[0];
    const items = await this.ds.query(`
      SELECT i.id, i.item_title AS "itemTitle", i.item_description AS "itemDescription",
             to_char(i.due_date,'YYYY-MM-DD') AS "dueDate", i.is_completed AS "isCompleted",
             i.priority, i.order_index AS "orderIndex",
             COALESCE(a.ids, ARRAY[]::uuid[]) AS "assigneeTeacherIds",
             COALESCE(a.names, ARRAY[]::text[]) AS "assigneeNames",
             COALESCE(a.people, '[]'::json) AS assignees,
             (a.ids)[1] AS "assigneeTeacherId", (a.names)[1] AS "assigneeName"
      FROM secretaria.meeting_items i
      LEFT JOIN LATERAL (
        SELECT array_agg(t.id ORDER BY t.full_name) AS ids,
               array_agg(t.full_name ORDER BY t.full_name) AS names,
               json_agg(json_build_object('id', t.id, 'fullName', t.full_name) ORDER BY t.full_name) AS people
        FROM secretaria.meeting_item_assignees mia
        JOIN secretaria.teachers t ON t.id=mia.teacher_id
        WHERE mia.meeting_item_id=i.id
      ) a ON true
      WHERE i.sheet_id=$1 ORDER BY i.order_index, i.created_at`, [id]);
    return { sheet, items };
  }

  @Post() @Roles('secretaria_admin', 'secretaria_staff', 'direccion')
  async create(@Req() req: any, @Body() b: SheetDto) {
    const r = await this.ds.query(
      `INSERT INTO secretaria.meeting_sheets(title, meeting_date, description, created_by) VALUES ($1,$2,$3,$4) RETURNING id`,
      [b.title, b.meetingDate, b.description || null, req.user?.id || null]);
    return { ok: true, id: r[0].id };
  }

  @Patch(':id') @Roles('secretaria_admin', 'secretaria_staff', 'direccion')
  async update(@Param('id') id: string, @Body() b: SheetDto) {
    await this.ds.query(
      `UPDATE secretaria.meeting_sheets SET title=COALESCE($2,title), meeting_date=COALESCE($3,meeting_date),
         description=$4, is_active=COALESCE($5,is_active), updated_at=now() WHERE id=$1`,
      [id, b.title, b.meetingDate, b.description ?? null, b.isActive ?? null]);
    return { ok: true };
  }

  @Delete(':id') @Roles('secretaria_admin', 'secretaria_staff', 'direccion')
  async remove(@Param('id') id: string) {
    await this.ds.query(`DELETE FROM secretaria.meeting_sheets WHERE id=$1`, [id]);
    return { ok: true };
  }

  // Ítems del orden del día (los profesores también participan: pueden añadir y marcar)
  @Post(':id/items') @Roles('secretaria_admin', 'secretaria_staff', 'direccion', 'secretaria_teacher')
  async addItem(@Param('id') sheetId: string, @Body() b: ItemDto) {
    const assigneeTeacherIds = assigneeIdsFrom(b) || [];
    return this.ds.transaction(async manager => {
      const ord = (await manager.query(`SELECT COALESCE(MAX(order_index),-1)+1 AS n FROM secretaria.meeting_items WHERE sheet_id=$1`, [sheetId]))[0].n;
      const r = await manager.query(
        `INSERT INTO secretaria.meeting_items(sheet_id, item_title, item_description, due_date, priority, assignee_teacher_id, order_index)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [sheetId, b.itemTitle.trim(), b.itemDescription || null, b.dueDate || null, b.priority || 'medium', assigneeTeacherIds[0] || null, ord]);
      if (assigneeTeacherIds.length) {
        await manager.query(
          `INSERT INTO secretaria.meeting_item_assignees(meeting_item_id, teacher_id)
           SELECT $1, unnest($2::uuid[])
           ON CONFLICT (meeting_item_id, teacher_id) DO NOTHING`,
          [r[0].id, assigneeTeacherIds]);
      }
      return { ok: true, id: r[0].id };
    });
  }

  @Patch('items/:itemId') @Roles('secretaria_admin', 'secretaria_staff', 'direccion', 'secretaria_teacher')
  async updateItem(@Param('itemId') itemId: string, @Body() b: UpdateItemDto) {
    const assigneeTeacherIds = assigneeIdsFrom(b);
    return this.ds.transaction(async manager => {
      const assignments: string[] = [];
      const params: unknown[] = [itemId];
      const assign = (column: string, value: unknown) => {
        params.push(value);
        assignments.push(`${column}=$${params.length}`);
      };

      if (b.itemTitle !== undefined) assign('item_title', b.itemTitle.trim());
      if (b.itemDescription !== undefined) assign('item_description', b.itemDescription);
      if (b.dueDate !== undefined) assign('due_date', b.dueDate);
      if (b.priority !== undefined) assign('priority', b.priority);
      if (b.isCompleted !== undefined) {
        params.push(b.isCompleted);
        const completedParam = `$${params.length}`;
        assignments.push(`is_completed=${completedParam}`);
        assignments.push(`completed_at=CASE WHEN ${completedParam} THEN now() ELSE NULL END`);
      }
      if (assigneeTeacherIds !== undefined) assign('assignee_teacher_id', assigneeTeacherIds[0] ?? null);

      if (assignments.length) {
        await manager.query(
          `UPDATE secretaria.meeting_items SET ${assignments.join(', ')} WHERE id=$1`,
          params);
      }
      if (assigneeTeacherIds !== undefined) {
        await manager.query(`DELETE FROM secretaria.meeting_item_assignees WHERE meeting_item_id=$1`, [itemId]);
        if (assigneeTeacherIds.length) {
          await manager.query(
            `INSERT INTO secretaria.meeting_item_assignees(meeting_item_id, teacher_id)
             SELECT $1, unnest($2::uuid[])
             ON CONFLICT (meeting_item_id, teacher_id) DO NOTHING`,
            [itemId, assigneeTeacherIds]);
        }
      }
      return { ok: true };
    });
  }

  // Marcar/desmarcar un ítem (atajo para el check)
  @Patch('items/:itemId/toggle') @Roles('secretaria_admin', 'secretaria_staff', 'direccion', 'secretaria_teacher')
  async toggleItem(@Param('itemId') itemId: string, @Query('done') done: string) {
    const d = done === 'true';
    await this.ds.query(
      `UPDATE secretaria.meeting_items SET is_completed=$2, completed_at=${d ? 'now()' : 'NULL'} WHERE id=$1`, [itemId, d]);
    return { ok: true };
  }

  @Delete('items/:itemId') @Roles('secretaria_admin', 'secretaria_staff', 'direccion', 'secretaria_teacher')
  async removeItem(@Param('itemId') itemId: string) {
    await this.ds.query(`DELETE FROM secretaria.meeting_items WHERE id=$1`, [itemId]);
    return { ok: true };
  }
}
