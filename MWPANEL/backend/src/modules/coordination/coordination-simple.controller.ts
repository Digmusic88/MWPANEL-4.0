import { Controller, Get, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Coordination - Simple')
@Controller('coordination')
export class CoordinationSimpleController {
  @Get('sheets')
  @ApiOperation({ summary: 'Get coordination sheets (simple)' })
  @ApiResponse({ status: 200, description: 'Simple response' })
  getSheets() {
    return {
      success: true,
      message: 'Coordination module simple - backend working without auth guards',
      data: [],
      timestamp: new Date().toISOString()
    };
  }

  @Get('sheets/stats')
  @ApiOperation({ summary: 'Get coordination stats (simple)' })
  @ApiResponse({ status: 200, description: 'Simple stats' })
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
  @ApiOperation({ summary: 'Create coordination sheet (simple)' })
  @ApiResponse({ status: 201, description: 'Simple creation response' })
  createSheet(@Body() createDto: any) {
    return {
      success: false,
      message: 'Creation not available - coordination module requires database setup',
      requested_data: createDto
    };
  }
}
