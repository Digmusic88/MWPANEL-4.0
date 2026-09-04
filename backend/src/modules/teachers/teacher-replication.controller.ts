import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';
import {
  TeacherReplicationRequestDto,
  TeacherReplicationSelectionDto,
} from './teacher-replication.dto';
import { TeacherReplicationProxyService } from './teacher-replication.service';

@Controller('secretaria/teacher-replication')
@UseGuards(SecretariaAuthGuard)
@Roles('secretaria_admin')
export class TeacherReplicationController {
  constructor(private readonly proxy: TeacherReplicationProxyService) {}

  @Get('status')
  status(@Req() request: any, @Query('includeInactive') includeInactive?: string) {
    return this.proxy.getStatus(
      request.headers.authorization,
      includeInactive === 'true',
    );
  }

  @Post('preview')
  preview(@Req() request: any, @Body() body: TeacherReplicationSelectionDto) {
    return this.proxy.preview(request.headers.authorization, body);
  }

  @Post('reconcile')
  reconcile(@Req() request: any, @Body() body: TeacherReplicationRequestDto) {
    return this.proxy.reconcile(request.headers.authorization, body);
  }
}
