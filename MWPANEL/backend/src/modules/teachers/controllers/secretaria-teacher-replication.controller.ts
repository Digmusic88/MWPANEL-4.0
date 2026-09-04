import { Body, Controller, Get, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import {
  ReconcileSecretariaTeachersDto,
  SecretariaTeacherSelectionDto,
} from '../dto/reconcile-secretaria-teachers.dto';
import { SecretariaTeacherReplicationService } from '../services/secretaria-teacher-replication.service';

@ApiTags('Administración · Integración Secretaría')
@Controller('admin/secretaria-teacher-replication')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class SecretariaTeacherReplicationController {
  constructor(
    private readonly replicationService: SecretariaTeacherReplicationService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Estado de la réplica Secretaría → MW Panel' })
  status(@Query('includeInactive') includeInactive?: string) {
    return this.replicationService.getStatuses(includeInactive === 'true');
  }

  @Post('preview')
  @ApiOperation({ summary: 'Previsualizar una reconciliación sin modificar datos' })
  preview(@Body() dto: SecretariaTeacherSelectionDto) {
    return this.replicationService.preview(dto.teacherIds, dto.correlationId);
  }

  @Post('reconcile')
  @ApiOperation({ summary: 'Garantizar perfil y ficha MW para docentes de Secretaría enlazados' })
  reconcile(@Request() request: any, @Body() dto: ReconcileSecretariaTeachersDto) {
    const actorUserId = request.user?.sub || request.user?.userId || request.user?.id;
    return this.replicationService.reconcile(dto, actorUserId);
  }
}
