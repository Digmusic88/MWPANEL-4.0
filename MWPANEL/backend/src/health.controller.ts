import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as os from 'os';
import { Public } from './common/decorators/public.decorator';
import { Roles } from './common/decorators/roles.decorator';
import { UserRole } from './modules/users/entities/user.entity';

/**
 * Sondas de disponibilidad y diagnóstico operativo.
 *
 * Este controlador no debe albergar funcionalidades de negocio ni respuestas
 * simuladas. Las dos sondas públicas revelan exclusivamente disponibilidad;
 * el diagnóstico detallado queda restringido a administración.
 */
@Controller('health')
@Roles(UserRole.ADMIN)
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get('status')
  getStatus() {
    return {
      status: 'OK',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('maintenance')
  getMaintenanceStatus() {
    return {
      enabled: process.env.MAINTENANCE_MODE === 'true',
    };
  }

  @Get('diagnostics')
  async runDiagnostics() {
    const startedAt = process.hrtime.bigint();
    let database: { status: 'up' | 'down'; latencyMs: number; error?: string };

    try {
      await this.dataSource.query('SELECT 1');
      database = {
        status: 'up',
        latencyMs: Number(process.hrtime.bigint() - startedAt) / 1_000_000,
      };
    } catch {
      database = {
        status: 'down',
        latencyMs: Number(process.hrtime.bigint() - startedAt) / 1_000_000,
        error: 'No se pudo verificar la conexión con la base de datos',
      };
    }

    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();

    return {
      status: database.status === 'up' ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      database,
      system: {
        cpuCores: os.cpus().length,
        loadAverage: os.loadavg(),
        memory: {
          totalBytes: totalMemory,
          usedBytes: totalMemory - freeMemory,
          freeBytes: freeMemory,
          usagePercent: totalMemory > 0
            ? Number((((totalMemory - freeMemory) / totalMemory) * 100).toFixed(2))
            : 0,
        },
      },
    };
  }
}
