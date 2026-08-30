import { Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { MonitoringService } from './monitoring.service';

@ApiTags('monitoring')
@Controller('monitoring')
export class MonitoringController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Get('health')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Estado real de los servicios del panel' })
  getHealth() {
    return this.monitoringService.getHealth();
  }

  @Get('metrics/system')
  @Roles(UserRole.ADMIN)
  getSystemMetrics() {
    return this.monitoringService.getSystemMetrics();
  }

  @Get('metrics/performance')
  @Roles(UserRole.ADMIN)
  getPerformanceMetrics() {
    return this.monitoringService.getPerformanceMetrics();
  }

  @Get('alerts/active')
  @Roles(UserRole.ADMIN)
  getActiveAlerts() {
    return this.monitoringService.getActiveAlerts();
  }

  @Get('alerts/rules')
  @Roles(UserRole.ADMIN)
  getAlertRules() {
    return this.monitoringService.getAlertRules();
  }

  @Get('alerts/history')
  @Roles(UserRole.ADMIN)
  getAlertHistory() {
    return this.monitoringService.getAlertHistory();
  }

  @Post('diagnostics/clear-cache')
  @Roles(UserRole.ADMIN)
  clearCache() {
    return this.monitoringService.clearCache();
  }
}
