import { Controller, Get, Put, Body, Param, Query, Request, UseGuards, BadRequestException } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { GradebookColumnSettingsService } from '../services/gradebook-column-settings.service';
import { UpsertColumnSettingsDto } from '../dto/gradebook-column-settings.dto';
import { GradebookColumnType } from '../entities/gradebook-column-settings.entity';

@Controller('gradebook-column-settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER)
export class GradebookColumnSettingsController {
  constructor(private readonly service: GradebookColumnSettingsService) {}

  @Get()
  async getForColumns(@Request() req, @Query('columns') columnsParam: string) {
    const columns = (columnsParam || '').split(',').filter(Boolean).map((entry) => {
      const [columnType, columnId] = entry.split(':');
      if (columnType !== 'activity' && columnType !== 'task') {
        throw new BadRequestException(`columnType inválido: ${columnType}`);
      }
      return { columnType: columnType as GradebookColumnType, columnId };
    });
    const map = await this.service.getForColumns(req.user.sub, columns);
    return Object.fromEntries(map);
  }

  @Put(':columnType/:columnId')
  upsert(
    @Request() req,
    @Param('columnType') columnType: GradebookColumnType,
    @Param('columnId') columnId: string,
    @Body() dto: UpsertColumnSettingsDto,
  ) {
    return this.service.upsert(req.user.sub, columnType, columnId, dto);
  }
}
