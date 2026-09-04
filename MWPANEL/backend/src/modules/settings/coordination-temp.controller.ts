import { Controller, Get, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Coordination Temporary')
@Controller('coordination')
export class CoordinationTempController {
  @Get('sheets')
  @ApiOperation({ summary: 'Get coordination sheets (temporary)' })
  @ApiResponse({ status: 200, description: 'Temporary response' })
  getSheets() {
    return {
      success: true,
      message: 'Coordinación backend funcionando - versión temporal',
      data: [],
      timestamp: new Date().toISOString()
    };
  }

  @Get('sheets/stats')
  @ApiOperation({ summary: 'Get coordination stats (temporary)' })
  @ApiResponse({ status: 200, description: 'Temporary stats' })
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
  @ApiOperation({ summary: 'Create coordination sheet (temporary)' })
  @ApiResponse({ status: 201, description: 'Temporary creation response' })
  createSheet(@Body() createDto: any) {
    return {
      success: false,
      message: 'Creación no disponible - módulo coordinación en desarrollo',
      requested_data: createDto
    };
  }
}
