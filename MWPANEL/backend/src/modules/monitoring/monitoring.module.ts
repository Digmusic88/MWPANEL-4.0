import { Module } from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import { MonitoringController } from './monitoring.controller';
import { MetricsInterceptor } from './interceptors/metrics.interceptor';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CacheModule } from '../cache/cache.module';
import { PrometheusController } from './prometheus.controller';

@Module({
  imports: [
    CacheModule,
  ],
  controllers: [MonitoringController, PrometheusController],
  providers: [
    MonitoringService,
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
  ],
  exports: [MonitoringService],
})
export class MonitoringModule {}
