import { MonitoringService } from './monitoring.service';

describe('MonitoringService', () => {
  const dataSource = {
    query: jest.fn(),
  } as any;
  const cacheService = {
    getStats: jest.fn(),
    healthCheck: jest.fn(),
    flush: jest.fn(),
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.query.mockResolvedValue([{ count: 3 }]);
    cacheService.getStats.mockResolvedValue({ hitRate: 92 });
    cacheService.healthCheck.mockResolvedValue({ status: 'healthy', latency: 2 });
    cacheService.flush.mockResolvedValue(true);
  });

  it('reports performance from observed requests instead of generated samples', async () => {
    const service = new MonitoringService(dataSource, cacheService);
    service.recordHttpRequest('GET', '/students', 200, 0.04);
    service.recordHttpRequest('POST', '/grades', 500, 0.1);

    const metrics = await service.getPerformanceMetrics();

    expect(metrics.responseTime).toBe(70);
    expect(metrics.errorRate).toBe(50);
    expect(metrics.sampleCount).toBe(2);
    expect(metrics.databaseConnections).toBe(3);
    expect(metrics.cacheHitRate).toBe(92);
  });

  it('clears the actual cache and reports failure honestly', async () => {
    const service = new MonitoringService(dataSource, cacheService);
    await expect(service.clearCache()).resolves.toMatchObject({ success: true });

    cacheService.flush.mockResolvedValue(false);
    await expect(service.clearCache()).rejects.toThrow('No se pudo limpiar Redis');
  });

  it('starts without fabricated history', () => {
    const service = new MonitoringService(dataSource, cacheService);
    expect(service.getAlertRules()).toHaveLength(3);
    expect(service.getAlertHistory()).toEqual([]);
  });

  it('exports observed requests in Prometheus text format', () => {
    const service = new MonitoringService(dataSource, cacheService);
    service.recordHttpRequest('GET', '/students', 200, 0.04);

    const output = service.getPrometheusMetrics();
    expect(output).toContain('http_requests_total{method="GET",route="/students",status_code="200"} 1');
    expect(output).toContain('http_request_duration_seconds_bucket{le="0.05"} 1');
    expect(output).toContain('http_request_duration_seconds_count 1');
  });

  it('records observed alert activation and resolution transitions', async () => {
    const service = new MonitoringService(dataSource, cacheService);
    const metrics = {
      cpu: { usage: 90 },
      memory: { usage: 40 },
      disk: { usage: 50 },
    } as any;
    jest.spyOn(service, 'getSystemMetrics').mockResolvedValue(metrics);

    await service.getActiveAlerts();
    expect(service.getAlertHistory()).toEqual([
      expect.objectContaining({ sourceAlertId: 'cpu', status: 'active', value: 90 }),
    ]);

    metrics.cpu.usage = 20;
    await service.getActiveAlerts();
    expect(service.getAlertHistory()[0]).toEqual(
      expect.objectContaining({ sourceAlertId: 'cpu', status: 'resolved' }),
    );
  });
});
