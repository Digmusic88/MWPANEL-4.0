import { Body, Controller, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import { Response } from 'express';
import { EvaluationSessionStatus } from './entities/evaluation-session.entity';
import { EvaluationSessionsService } from './services/evaluation-sessions.service';

@ApiTags('Sesiones de evaluación')
@Controller('evaluation-sessions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EvaluationSessionsController {
  constructor(private readonly service: EvaluationSessionsService) {}
  @Get() @Roles(UserRole.ADMIN, UserRole.TEACHER) list(@CurrentUser() user: any, @Query('evaluationPeriodId') periodId?: string) { return this.service.list(user, periodId); }
  @Get(':id') @Roles(UserRole.ADMIN, UserRole.TEACHER) get(@Param('id') id: string, @CurrentUser() user: any) { return this.service.get(id, user); }
  @Post() @Roles(UserRole.ADMIN) create(@Body() body: any, @CurrentUser() user: any) { return this.service.create(body, user); }
  @Patch(':id/content') @Roles(UserRole.ADMIN, UserRole.TEACHER) update(@Param('id') id: string, @Body() body: any, @CurrentUser() user: any) { const { reason, ...data } = body; return this.service.updateWorkingData(id, data, user, reason); }
  @Post(':id/status') @Roles(UserRole.ADMIN) status(@Param('id') id: string, @Body() body: { status: EvaluationSessionStatus; reason: string }, @CurrentUser() user: any) { return this.service.setStatus(id, body.status, user, body.reason); }
  @Post(':id/sign') @Roles(UserRole.ADMIN, UserRole.TEACHER) sign(@Param('id') id: string, @CurrentUser() user: any) { return this.service.sign(id, user); }
  @Post(':id/approve-close') @Roles(UserRole.ADMIN) close(@Param('id') id: string, @Body('reason') reason: string, @CurrentUser() user: any) { return this.service.approveAndClose(id, user, reason); }
  @Get(':id/signed-minutes.pdf') @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async downloadSignedMinutes(@Param('id') id: string, @CurrentUser() user: any, @Res() res: Response) {
    const { fullPath, fileName } = await this.service.getSignedMinutesPdfPath(id, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.sendFile(fullPath);
  }
}
