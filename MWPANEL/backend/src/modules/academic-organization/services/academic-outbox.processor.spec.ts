import { AcademicOutboxProcessor } from './academic-outbox.processor';

describe('AcademicOutboxProcessor', () => {
  it('recupera eventos processing cuyo lease expiró y renueva el lease al reclamarlos', async () => {
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([
          { id: 'event-1', eventType: 'academic.group.created', payload: {} },
        ])
        .mockResolvedValueOnce([]),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const processor = new AcademicOutboxProcessor(dataSource, {} as any);
    await expect((processor as any).claim(10)).resolves.toHaveLength(1);
    expect(manager.query.mock.calls[0][0]).toContain("status = 'processing'");
    expect(manager.query.mock.calls[1][0]).toContain("interval '5 minutes'");
  });

  it('persiste una notificación idempotente antes de emitir la invalidación en tiempo real', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) } as any;
    const gateway = { sendAcademicUpdate: jest.fn() } as any;
    const processor = new AcademicOutboxProcessor(dataSource, gateway);
    await (processor as any).deliver({
      id: 'event-1',
      eventType: 'academic.group.created',
      payload: {
        recipientUserIds: ['user-1', 'user-1'],
        update: { entityType: 'group', entityId: 'group-1', action: 'created' },
      },
    });
    expect(dataSource.query.mock.calls[0][0]).toContain(
      'INSERT INTO notifications'
    );
    expect(dataSource.query.mock.calls[0][0]).toContain(
      'ON CONFLICT ("sourceEventId", "userId")'
    );
    expect(dataSource.query.mock.calls[0][0]).toContain(
      "WHEN 'teacher' THEN '/teacher/groups'"
    );
    expect(dataSource.query.mock.calls[0][0]).toContain(
      "WHEN 'family' THEN '/family/schedule'"
    );
    expect(gateway.sendAcademicUpdate).toHaveBeenCalledWith(
      ['user-1'],
      expect.objectContaining({ entityId: 'group-1' })
    );
    expect(dataSource.query.mock.calls[1][0]).toContain("status = 'processed'");
  });

  it('envía a dead letter tras agotar reintentos sin registrar datos sensibles', async () => {
    const dataSource = {
      query: jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('fallo de entrega'), {
            name: 'DeliveryError',
          })
        )
        .mockResolvedValueOnce([]),
    } as any;
    const processor = new AcademicOutboxProcessor(dataSource, {
      sendAcademicUpdate: jest.fn(),
    } as any);
    await (processor as any).deliver({
      id: 'event-10',
      eventType: 'academic.attendance.session_recorded',
      payload: {
        recipientUserIds: ['user-1'],
        update: {
          entityType: 'attendance_session',
          entityId: 'session-1',
          action: 'attendance_recorded',
        },
      },
    });
    expect(dataSource.query.mock.calls[1][0]).toContain("THEN 'dead_letter'");
    expect(dataSource.query.mock.calls[1][1]).toEqual([
      'event-10',
      'DeliveryError',
      10,
    ]);
  });

  it('limpia solo idempotencia vencida y sobres ya entregados, conservando auditoría y notificaciones', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) } as any;
    const dataSource = {
      isInitialized: true,
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const processor = new AcademicOutboxProcessor(dataSource, {} as any);
    await processor.cleanupDeliveredArtifacts();
    const sql = manager.query.mock.calls.map(([value]) => value).join('\n');
    expect(sql).toContain("status = 'completed'");
    expect(sql).toContain("status = 'processed'");
    expect(sql).toContain("interval '90 days'");
    expect(sql).toContain("status = 'dead_letter'");
    expect(sql).not.toContain('DELETE FROM academic_audit_logs');
    expect(sql).not.toContain('DELETE FROM notifications');
  });
});
