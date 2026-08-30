import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { MonitoringService } from './monitoring.service';

@Controller()
export class PrometheusController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Get('metrics')
  @Public()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getMetrics(): string {
    return this.monitoringService.getPrometheusMetrics();
  }
}
