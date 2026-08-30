import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { NotificationCenter } from '../NotificationCenter';
import apiClient from '@/services/apiClient';

vi.mock('@/services/apiClient', () => ({
  default: {
    get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn(),
  },
}));

vi.mock('../common/SafeBadge', () => ({
  default: ({ count, children }: any) => <div data-testid="notification-badge" data-count={count}>{children}</div>,
}));

vi.mock('antd', async () => {
  const actual: any = await vi.importActual('antd');
  return {
    ...actual,
    Dropdown: ({ children, popupRender, open, onOpenChange }: any) => (
      <div>
        <div onClick={() => onOpenChange(!open)}>{children}</div>
        {open ? <div data-testid="notification-panel">{popupRender()}</div> : null}
      </div>
    ),
  };
});

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'student' } }) }));
vi.mock('@/hooks/useUnreadMessages', () => ({ useUnreadMessages: () => ({ unreadCount: 0 }) }));
vi.mock('@/hooks/usePendingAttendanceRequests', () => ({ usePendingAttendanceRequests: () => ({ pendingCount: 0 }) }));
vi.mock('@/hooks/useStudentNotifications', () => ({
  useStudentNotifications: () => ({ pendingTasks: 0, pendingEvaluations: 0, pendingRubrics: 0, pendingActivities: 0 }),
}));
vi.mock('@/hooks/useTeacherNotificationBadges', () => ({
  useTeacherNotificationBadges: () => ({ pendingSubmissions: 0, correctionsReady: 0, pendingEvaluations: 0, pendingRubrics: 0, pendingActivities: 0 }),
}));
vi.mock('@/hooks/useStaffTaskCounts', () => ({ useStaffTaskCounts: () => ({ counts: {}, hasUrgentTasks: false }) }));
vi.mock('@/hooks/useFamilyTaskBadges', () => ({ useFamilyTaskBadges: () => ({ overdueCount: 0, returnedCount: 0 }) }));

const notifications = [{
  id: 'n1', title: 'Nueva tarea', content: 'Tarea de matemáticas',
  type: 'announcement', status: 'unread', createdAt: new Date().toISOString(),
}];

describe('NotificationCenter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.get).mockImplementation(async (url: string) => ({
      data: url.endsWith('/unread-count') ? { count: 1 } : notifications,
    } as any));
    vi.mocked(apiClient.patch).mockResolvedValue({ data: {} } as any);
    vi.mocked(apiClient.post).mockResolvedValue({ data: {} } as any);
  });

  const mount = () => render(<MemoryRouter><NotificationCenter /></MemoryRouter>);

  it('carga el contador real y expone un botón accesible', async () => {
    mount();
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('notification-badge')).toHaveAttribute('data-count', '1'));
    expect(apiClient.get).toHaveBeenCalledWith('/communications/notifications');
    expect(apiClient.get).toHaveBeenCalledWith('/communications/notifications/unread-count');
  });

  it('abre el panel y muestra datos devueltos por el backend', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    await waitFor(() => expect(screen.getByTestId('notification-panel')).toBeInTheDocument());
    expect(await screen.findByText('Nueva tarea')).toBeInTheDocument();
    expect(screen.getByText('Tarea de matemáticas')).toBeInTheDocument();
  });

  it('marca todas como leídas mediante el endpoint vigente', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    fireEvent.click(await screen.findByRole('button', { name: /Marcar todas como leídas/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/communications/notifications/mark-all-read'));
  });

  it('degrada el contador a cero si el backend falla', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new Error('network'));
    mount();
    await waitFor(() => expect(screen.getByTestId('notification-badge')).toHaveAttribute('data-count', '0'));
  });
});
