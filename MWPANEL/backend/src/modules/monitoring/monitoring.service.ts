import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import * as os from 'os';
import { promises as fs } from 'fs';
import * as path from 'path';

interface RequestSample {
  method: string;
  route: string;
  timestamp: number;
  durationMs: number;
  statusCode: number;
}

@Injectable()
export class MonitoringService {
  private readonly startedAt = Date.now();
  private readonly requestSamples: RequestSample[] = [];
  private readonly prometheusRequestCounts = new Map<string, number>();
  private readonly prometheusDurationBuckets = new Map<number, number>();
  private prometheusDurationCount = 0;
  private prometheusDurationSum = 0;
  private readonly alertHistory: Array<Record<string, unknown>> = [];
  private readonly activeAlertIds = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly cacheService: CacheService,
  ) {}

  recordHttpRequest(_method: string, _route: string, statusCode: number, durationSeconds: number): void {
    const now = Date.now();
    this.requestSamples.push({
      method: _method,
      route: _route,
      timestamp: now,
      durationMs: durationSeconds * 1000,
      statusCode,
    });
    const metricKey = `${_method}\u0000${_route}\u0000${statusCode}`;
    this.prometheusRequestCounts.set(metricKey, (this.prometheusRequestCounts.get(metricKey) ?? 0) + 1);
    this.prometheusDurationCount += 1;
    this.prometheusDurationSum += durationSeconds;
    for (const bucket of [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5]) {
      if (durationSeconds <= bucket) {
        this.prometheusDurationBuckets.set(bucket, (this.prometheusDurationBuckets.get(bucket) ?? 0) + 1);
      }
    }
    const cutoff = now - 60 * 60 * 1000;
    while (this.requestSamples[0]?.timestamp < cutoff) this.requestSamples.shift();
  }

  getPrometheusMetrics(): string {
    const buckets = [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5];
    const lines = [
      '# HELP http_requests_total Total HTTP requests observed by this process.',
      '# TYPE http_requests_total counter',
    ];
    for (const [key, count] of this.prometheusRequestCounts) {
      const [method, route, statusCode] = key.split('\u0000');
      lines.push(`http_requests_total{method="${this.escapeMetricLabel(method)}",route="${this.escapeMetricLabel(route)}",status_code="${statusCode}"} ${count}`);
    }

    lines.push(
      '# HELP http_request_duration_seconds HTTP request duration in seconds.',
      '# TYPE http_request_duration_seconds histogram',
    );
    for (const bucket of buckets) {
      const count = this.prometheusDurationBuckets.get(bucket) ?? 0;
      lines.push(`http_request_duration_seconds_bucket{le="${bucket}"} ${count}`);
    }
    lines.push(`http_request_duration_seconds_bucket{le="+Inf"} ${this.prometheusDurationCount}`);
    lines.push(`http_request_duration_seconds_sum ${this.prometheusDurationSum}`);
    lines.push(`http_request_duration_seconds_count ${this.prometheusDurationCount}`);
    lines.push('');
    return lines.join('\n');
  }

  private escapeMetricLabel(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
  }

  async getSystemMetrics() {
    const [disk, network] = await Promise.all([this.getDiskMetrics(), this.getNetworkMetrics()]);
    const totalMemory = os.totalmem();
    const availableMemory = os.freemem();
    const usedMemory = totalMemory - availableMemory;

    return {
      cpu: {
        usage: this.getCpuUsage(),
        cores: os.cpus().length,
        loadAverage: os.loadavg(),
      },
      memory: {
        used: usedMemory,
        total: totalMemory,
        usage: this.percentage(usedMemory, totalMemory),
        available: availableMemory,
      },
      disk,
      network,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  async getPerformanceMetrics() {
    const now = Date.now();
    const minuteSamples = this.requestSamples.filter((sample) => sample.timestamp >= now - 60_000);
    const durations = minuteSamples.map((sample) => sample.durationMs);
    const errors = minuteSamples.filter((sample) => sample.statusCode >= 500).length;
    const [dbConnections, cacheStats] = await Promise.all([
      this.getDatabaseConnectionCount(),
      this.cacheService.getStats(),
    ]);

    return {
      responseTime: durations.length ? this.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : 0,
      throughput: this.round(minuteSamples.length / 60),
      errorRate: this.percentage(errors, minuteSamples.length),
      activeConnections: minuteSamples.length,
      cacheHitRate: cacheStats.hitRate,
      databaseConnections: dbConnections,
      timestamp: new Date().toISOString(),
      sampleWindowSeconds: 60,
      sampleCount: minuteSamples.length,
    };
  }

  async getHealth() {
    const checkedAt = new Date().toISOString();
    const [database, cache, storage] = await Promise.all([
      this.checkDatabase(),
      this.cacheService.healthCheck(),
      this.checkStorage(),
    ]);
    const services = [
      { name: 'API Backend', status: 'healthy', uptime: process.uptime(), lastCheck: checkedAt, responseTime: 0 },
      { name: 'PostgreSQL', ...database, uptime: process.uptime(), lastCheck: checkedAt },
      { name: 'Redis Cache', ...cache, responseTime: cache.latency, uptime: process.uptime(), lastCheck: checkedAt },
      { name: 'Almacenamiento', ...storage, uptime: process.uptime(), lastCheck: checkedAt },
    ];

    return {
      status: services.every((service) => service.status === 'healthy') ? 'healthy' : 'degraded',
      uptime: process.uptime(),
      startedAt: new Date(this.startedAt).toISOString(),
      timestamp: checkedAt,
      services,
    };
  }

  async getActiveAlerts() {
    const metrics = await this.getSystemMetrics();
    const alerts: Array<Record<string, unknown>> = [];
    this.addThresholdAlert(alerts, 'cpu', 'Uso elevado de CPU', metrics.cpu.usage, 85, 'high');
    this.addThresholdAlert(alerts, 'memory', 'Uso elevado de memoria', metrics.memory.usage, 85, 'high');
    this.addThresholdAlert(alerts, 'disk', 'Espacio de disco reducido', metrics.disk.usage, 90, 'critical');
    this.recordAlertTransitions(alerts);
    return alerts;
  }

  getAlertRules() {
    return [
      this.rule('cpu', 'Uso elevado de CPU', 'cpu.usage', 85, 'high', 'system'),
      this.rule('memory', 'Uso elevado de memoria', 'memory.usage', 85, 'high', 'system'),
      this.rule('disk', 'Espacio de disco reducido', 'disk.usage', 90, 'critical', 'storage'),
    ];
  }

  getAlertHistory(): Array<Record<string, unknown>> {
    return [...this.alertHistory];
  }

  async clearCache(): Promise<{ success: true; clearedAt: string }> {
    const cleared = await this.cacheService.flush();
    if (!cleared) throw new Error('No se pudo limpiar Redis');
    return { success: true, clearedAt: new Date().toISOString() };
  }

  private getCpuUsage(): number {
    const cpus = os.cpus();
    const totals = cpus.reduce((acc, cpu) => {
      const total = Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
      return { idle: acc.idle + cpu.times.idle, total: acc.total + total };
    }, { idle: 0, total: 0 });
    return this.round(100 - this.percentage(totals.idle, totals.total));
  }

  private async getDiskMetrics() {
    const stats = await fs.statfs('/');
    const total = stats.blocks * stats.bsize;
    const available = stats.bavail * stats.bsize;
    const used = total - available;
    return { used, total, usage: this.percentage(used, total), available };
  }

  private async getNetworkMetrics() {
    try {
      const content = await fs.readFile('/proc/net/dev', 'utf8');
      let bytesIn = 0;
      let bytesOut = 0;
      let packetsIn = 0;
      let packetsOut = 0;
      for (const line of content.split('\n').slice(2)) {
        const [rawInterface, rawValues] = line.split(':');
        if (!rawValues || rawInterface.trim() === 'lo') continue;
        const values = rawValues.trim().split(/\s+/).map(Number);
        bytesIn += values[0] || 0;
        packetsIn += values[1] || 0;
        bytesOut += values[8] || 0;
        packetsOut += values[9] || 0;
      }
      return { bytesIn, bytesOut, packetsIn, packetsOut };
    } catch {
      return { bytesIn: 0, bytesOut: 0, packetsIn: 0, packetsOut: 0 };
    }
  }

  private async getDatabaseConnectionCount(): Promise<number> {
    const rows = await this.dataSource.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database()");
    return Number(rows[0]?.count ?? 0);
  }

  private async checkDatabase() {
    const start = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'healthy' as const, responseTime: Date.now() - start };
    } catch (error) {
      return { status: 'unhealthy' as const, responseTime: Date.now() - start, error: error instanceof Error ? error.message : 'Error de conexión' };
    }
  }

  private async checkStorage() {
    const start = Date.now();
    const uploadPath = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads');
    try {
      await fs.access(uploadPath, 6);
      return { status: 'healthy' as const, responseTime: Date.now() - start };
    } catch (error) {
      return { status: 'unhealthy' as const, responseTime: Date.now() - start, error: error instanceof Error ? error.message : 'Ruta no accesible' };
    }
  }

  private addThresholdAlert(alerts: Array<Record<string, unknown>>, id: string, name: string, value: number, threshold: number, severity: 'high' | 'critical') {
    if (value < threshold) return;
    alerts.push({
      id,
      name,
      severity,
      status: 'active',
      message: `${name}: ${value}% (umbral ${threshold}%)`,
      timestamp: new Date().toISOString(),
      category: id === 'disk' ? 'storage' : 'system',
      value,
      threshold,
    });
  }

  private recordAlertTransitions(currentAlerts: Array<Record<string, unknown>>): void {
    const checkedAt = new Date().toISOString();
    const currentIds = new Set(currentAlerts.map((alert) => String(alert.id)));

    for (const alert of currentAlerts) {
      const alertId = String(alert.id);
      if (this.activeAlertIds.has(alertId)) continue;
      this.alertHistory.unshift({
        ...alert,
        id: `${alertId}-activated-${Date.now()}`,
        sourceAlertId: alertId,
        timestamp: checkedAt,
      });
    }

    for (const previousId of this.activeAlertIds) {
      if (currentIds.has(previousId)) continue;
      const previous = this.alertHistory.find((entry) => entry.sourceAlertId === previousId);
      this.alertHistory.unshift({
        ...(previous || { name: previousId, severity: 'high', category: 'system' }),
        id: `${previousId}-resolved-${Date.now()}`,
        sourceAlertId: previousId,
        status: 'resolved',
        message: `${String(previous?.name || previousId)}: condición normalizada`,
        timestamp: checkedAt,
      });
    }

    this.activeAlertIds.clear();
    currentIds.forEach((id) => this.activeAlertIds.add(id));
    if (this.alertHistory.length > 200) this.alertHistory.length = 200;
  }

  private rule(id: string, name: string, metric: string, threshold: number, severity: 'high' | 'critical', category: string) {
    return { id, name, description: `${name} por encima del ${threshold}%`, metric, condition: '>', threshold, severity, enabled: true, category };
  }

  private percentage(value: number, total: number): number {
    return total > 0 ? this.round((value / total) * 100) : 0;
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
