import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (payload?: any) => void>();
  const socket = {
    on: vi.fn((event: string, handler: (payload?: any) => void) => {
      handlers.set(event, handler);
      return socket;
    }),
    disconnect: vi.fn(),
  };
  return {
    handlers,
    socket,
    io: vi.fn(() => socket),
    authState: { accessToken: 'token-1' as string | null },
    notifications: {
      fetchAllBadges: vi.fn(async () => undefined),
      setMessagesBadge: vi.fn(),
      setNotificationsBadge: vi.fn(),
    },
  };
});

vi.mock('socket.io-client', () => ({ io: mocks.io }));
vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (state: typeof mocks.authState) => unknown) =>
    selector(mocks.authState),
}));
vi.mock('@/store/notificationStore', () => ({
  useNotificationStore: {
    getState: () => mocks.notifications,
  },
}));

import {
  getRealtimeBaseUrl,
  useRealtimeNotifications,
} from '../useRealtimeNotifications';

describe('useRealtimeNotifications', () => {
  beforeEach(() => {
    mocks.handlers.clear();
    mocks.io.mockClear();
    mocks.socket.on.mockClear();
    mocks.socket.disconnect.mockClear();
    mocks.notifications.fetchAllBadges.mockClear();
    mocks.notifications.setMessagesBadge.mockClear();
    mocks.notifications.setNotificationsBadge.mockClear();
  });

  it.each([
    ['https://api.example.org/api', 'https://api.example.org'],
    ['https://school.example.org/api/', 'https://school.example.org'],
    ['/api', ''],
    ['http://localhost:3000', 'http://localhost:3000'],
  ])('derives a safe realtime base from %s', (apiUrl, expected) => {
    expect(getRealtimeBaseUrl(apiUrl)).toBe(expected);
  });

  it('shares one authenticated socket across several consumers', () => {
    const first = renderHook(() => useRealtimeNotifications());
    const second = renderHook(() => useRealtimeNotifications());

    expect(mocks.io).toHaveBeenCalledTimes(1);
    expect(mocks.io).toHaveBeenCalledWith(
      '/ws',
      expect.objectContaining({
        auth: { token: 'Bearer token-1' },
      })
    );

    first.unmount();
    expect(mocks.socket.disconnect).not.toHaveBeenCalled();
    second.unmount();
    expect(mocks.socket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed counts and academic invalidation payloads', () => {
    const academicListener = vi.fn();
    window.addEventListener('mw:academic-updated', academicListener);
    const hook = renderHook(() => useRealtimeNotifications());

    mocks.handlers.get('new_message')?.({ unreadCount: Number.NaN });
    mocks.handlers.get('badge_update')?.({ messages: -1, notifications: 3.8 });
    expect(mocks.notifications.setMessagesBadge).not.toHaveBeenCalled();
    expect(mocks.notifications.setNotificationsBadge).toHaveBeenCalledWith(3);

    mocks.handlers.get('academic_updated')?.({
      entityType: 'student',
      entityId: 'secret',
    });
    expect(academicListener).not.toHaveBeenCalled();
    mocks.handlers.get('academic_updated')?.({
      entityType: 'session',
      entityId: 'session-1',
      action: 'created',
      correlationId: 'correlation-1',
    });
    expect(academicListener).toHaveBeenCalledTimes(1);
    mocks.handlers.get('academic_updated')?.({
      entityType: 'subject',
      entityId: 'subject-1',
      action: 'appearance_updated',
      correlationId: 'correlation-2',
    });
    expect(academicListener).toHaveBeenCalledTimes(2);
    mocks.handlers.get('academic_updated')?.({
      entityType: 'attendance_request',
      entityId: 'request-1',
      action: 'resolved',
      correlationId: 'request-1',
    });
    expect(academicListener).toHaveBeenCalledTimes(3);

    hook.unmount();
    window.removeEventListener('mw:academic-updated', academicListener);
  });
});
