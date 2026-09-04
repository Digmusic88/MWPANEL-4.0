import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../../services/apiClient';
import { useAuthStore } from '../authStore';
import { useNotificationStore } from '../notificationStore';

vi.mock('../../services/apiClient', () => ({
  AUTH_SESSION_ENDED_EVENT: 'mw-panel:auth-session-ended',
  beginLogout: vi.fn(),
  resetLoggingOutFlag: vi.fn(),
  default: {
    get: vi.fn(),
  },
}));

describe('notificationStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'teacher-1', role: 'teacher' } as any,
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
    });
    useNotificationStore.getState().resetAllBadges();
  });

  it('loads the blog badge through the canonical unread endpoint', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { count: 3 } });

    await useNotificationStore.getState().fetchBlogPostsBadge();

    expect(apiClient.get).toHaveBeenCalledWith('/blog-posts/unread/count');
    expect(useNotificationStore.getState().badges.blogPosts).toBe(3);
  });

  it('does not request protected badges after the session has ended', async () => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
    });

    await useNotificationStore.getState().fetchBlogPostsBadge();
    await useNotificationStore.getState().fetchAllBadges();

    expect(apiClient.get).not.toHaveBeenCalled();
    expect(useNotificationStore.getState().badges.blogPosts).toBe(0);
  });
});
