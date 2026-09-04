/**
 * @archivo: staff-meetings.controller.ts
 * @modulo: Staff (Claustro)
 * @funcion: Controller para API de reuniones del claustro
 */

import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { StaffMeetingsService } from '../services/staff-meetings.service';
import { CreateStaffMeetingDto, CreateAgendaItemDto } from '../dto/create-staff-meeting.dto';
import { UpdateStaffMeetingDto, UpdateMeetingNotesDto, UpdateAgendaItemDto, ReorderAgendaDto } from '../dto/update-staff-meeting.dto';
import { StaffMeetingFiltersDto } from '../dto/staff-filters.dto';
import { CreateAgendaCommentDto, UpdateAgendaCommentDto } from '../dto/agenda-comment.dto';

@Controller('staff/meetings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.TEACHER)
export class StaffMeetingsController {
  constructor(private readonly meetingsService: StaffMeetingsService) {}

  @Post()
  create(
    @Body() dto: CreateStaffMeetingDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.create(dto, user.id);
  }

  @Get()
  findAll(
    @Query() filters: StaffMeetingFiltersDto,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.findAll(filters, user.id, user.role);
  }

  @Get('upcoming')
  findUpcoming(
    @Query('limit') limit: number | undefined,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.findUpcoming(limit, user.id, user.role);
  }

  @Get('stats')
  getStats(@CurrentUser() user: { id: string; role: UserRole }) {
    return this.meetingsService.getStats(user.id, user.role);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.findOne(id, user.id, user.role);
  }

  @Get(':id/tasks')
  async getMeetingTasks(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    const meeting = await this.meetingsService.findOne(id, user.id, user.role);
    return meeting.tasks;
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffMeetingDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.update(id, dto, user.id);
  }

  @Patch(':id/notes')
  updateNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMeetingNotesDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.updateNotes(id, dto, user.id);
  }

  @Post(':id/agenda')
  addAgendaItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAgendaItemDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.addAgendaItem(id, dto, user.id);
  }

  @Patch(':id/agenda/reorder')
  reorderAgenda(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderAgendaDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.reorderAgendaItems(id, dto.orderedIds, user.id);
  }

  @Patch(':id/agenda/:agendaId')
  updateAgendaItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @Body() dto: UpdateAgendaItemDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.updateAgendaItem(id, agendaId, dto, user.id);
  }

  @Get(':id/agenda/:agendaId/comments')
  getAgendaComments(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.getAgendaComments(id, agendaId, user.id, user.role);
  }

  @Post(':id/agenda/:agendaId/comments')
  createAgendaComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @Body() dto: CreateAgendaCommentDto,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.createAgendaComment(id, agendaId, dto, user.id, user.role);
  }

  @Patch(':id/agenda/:agendaId/comments/:commentId')
  updateAgendaComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: UpdateAgendaCommentDto,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.updateAgendaComment(
      id, agendaId, commentId, dto, user.id, user.role,
    );
  }

  @Delete(':id/agenda/:agendaId/comments/:commentId')
  deleteAgendaComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUser() user: { id: string; role: UserRole },
  ) {
    return this.meetingsService.deleteAgendaComment(
      id, agendaId, commentId, user.id, user.role,
    );
  }

  @Delete(':id/agenda/:agendaId')
  deleteAgendaItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('agendaId', ParseUUIDPipe) agendaId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.deleteAgendaItem(id, agendaId, user.id);
  }

  @Delete(':id')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.meetingsService.delete(id, user.id);
  }
}
