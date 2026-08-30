import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { CustomFieldDefinitionService } from '../services/custom-field-definition.service';
import { CreateCustomFieldDefinitionDto, UpdateCustomFieldDefinitionDto } from '../dto/custom-field-definition.dto';

@Controller('student-custom-fields/definitions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CustomFieldDefinitionController {
  constructor(private readonly service: CustomFieldDefinitionService) {}

  @Get() @Roles(UserRole.ADMIN)
  list() {
    return this.service.list(false);
  }

  @Post() @Roles(UserRole.ADMIN)
  create(@Body() dto: CreateCustomFieldDefinitionDto) {
    return this.service.create(dto);
  }

  @Patch(':id') @Roles(UserRole.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateCustomFieldDefinitionDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id') @Roles(UserRole.ADMIN)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
