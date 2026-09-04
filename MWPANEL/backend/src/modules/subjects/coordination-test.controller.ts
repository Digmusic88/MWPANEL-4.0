import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('Coordination Test')
@Controller('coordination')
export class CoordinationTestController {
  @Get('sheets')
  @ApiOperation({ summary: 'Get coordination sheets (test in subjects)' })
  @ApiResponse({ status: 200, description: 'Test response from subjects module' })
  getSheets() {
    return {
      success: true,
      message: 'Coordination working from subjects module!',
      data: [],
      timestamp: new Date().toISOString()
    };
  }

  @Get('sheets/stats')
  @ApiOperation({ summary: 'Get coordination stats (test)' })
  @ApiResponse({ status: 200, description: 'Test stats' })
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
}
