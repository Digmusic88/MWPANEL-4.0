import { Controller, Get, Post, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Coordination - Placeholder')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('coordination')
export class CoordinationPlaceholderController {
  @Get('sheets')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Get coordination sheets (placeholder)' })
  @ApiResponse({ status: 200, description: 'Placeholder response' })
  getSheets() {
    return {
      success: true,
      message: 'Coordination module placeholder - backend not yet configured with database tables',
      data: [],
      timestamp: new Date().toISOString()
    };
  }

  @Get('sheets/stats')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Get coordination stats (placeholder)' })
  @ApiResponse({ status: 200, description: 'Placeholder stats' })
  getStats() {
    return {
      total_sheets: 0,
      active_sheets: 0,
      total_items: 0,
      completed_items: 0,
      pending_items: 0,
      overdue_items: 0,
      overall_progress: 0,
      items_by_priority: { low: 0, medium: 0, high: 0 },
      items_by_assignment: { all: 0, individual: 0, department: 0 }
    };
  }

  @Post('sheets')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Create coordination sheet (placeholder)' })
  @ApiResponse({ status: 201, description: 'Placeholder creation response' })
  createSheet(@Body() createDto: any, @Request() req: any) {
    return {
      success: false,
      message: 'Creation not available - coordination module requires database setup',
      requested_data: createDto,
      user: req.user?.email
    };
  }
}
