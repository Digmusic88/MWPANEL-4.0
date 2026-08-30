import { describe, expect, it } from 'vitest';
import { toAlertSummary } from '../persistentNotifications';

describe('persistent student notifications adapter', () => {
  it('preserves persisted read state and content', () => {
    const summary = toAlertSummary([
      {
        id: 'unread-attendance',
        type: 'attendance',
        title: 'Falta registrada',
        content: 'Se ha registrado una ausencia.',
        status: 'unread',
        createdAt: '2026-07-29T10:00:00.000Z',
      },
      {
        id: 'read-reminder',
        type: 'reminder',
        title: 'Recordatorio',
        content: 'Entrega pendiente.',
        status: 'read',
        createdAt: '2026-07-28T10:00:00.000Z',
      },
    ]);

    expect(summary.totalAlerts).toBe(2);
    expect(summary.unviewedAlerts).toBe(1);
    expect(summary.alertsByType).toEqual({ attendance: 1, reminder: 1 });
    expect(summary.alerts[0]).toMatchObject({
      id: 'unread-attendance',
      description: 'Se ha registrado una ausencia.',
      isViewed: false,
      priority: 'high',
    });
    expect(summary.alerts[1]).toMatchObject({ isViewed: true, priority: 'low' });
  });
});
