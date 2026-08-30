import { Controller, Get, Post, Patch, Delete, Body, Param, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { TeacherValueTemplateService } from '../services/teacher-value-template.service';
import { CreateValueTemplateDto, UpdateValueTemplateDto } from '../dto/teacher-value-template.dto';

@Controller('teacher-value-templates')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER)
export class TeacherValueTemplateController {
  constructor(private readonly service: TeacherValueTemplateService) {}

  @Get()
  list(@Request() req) {
    return this.service.list(req.user.sub);
  }

  @Post()
  create(@Request() req, @Body() dto: CreateValueTemplateDto) {
    return this.service.create(req.user.sub, dto);
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdateValueTemplateDto) {
    return this.service.update(id, req.user.sub, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(id, req.user.sub);
  }
}
