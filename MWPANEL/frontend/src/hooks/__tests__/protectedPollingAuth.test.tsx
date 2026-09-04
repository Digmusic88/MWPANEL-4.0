import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staffCounts: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../../services/staffService', () => ({
  staffTasksApi: { getMyTaskCounts: mocks.staffCounts },
}));

vi.mock('../../services/apiClient', () => ({
  AUTH_SESSION_ENDED_EVENT: 'mw-panel:auth-session-ended',
  beginLogout: vi.fn(),
  resetLoggingOutFlag: vi.fn(),
  apiClient: { get: mocks.get, post: mocks.post },
  default: { get: mocks.get, post: mocks.post },
}));

import { useStaffTaskCounts } from '../useStaffTaskCounts';
import { useUnreadBlogPosts } from '../useUnreadBlogPosts';
import { useAuthStore } from '../../store/authStore';

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

describe('protected background polling', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useAuthStore.setState({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  it('does not start staff or blog queries without an authenticated token', () => {
    const wrapper = wrapperFor(queryClient);
    renderHook(() => useStaffTaskCounts(), { wrapper });
    renderHook(() => useUnreadBlogPosts(), { wrapper });

    expect(mocks.staffCounts).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('starts both queries for an authenticated teacher', async () => {
    useAuthStore.setState({
      user: { id: 'teacher-1', role: 'teacher' } as any,
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
      isLoading: false,
    });
    mocks.staffCounts.mockResolvedValue({
      pendingAcceptance: 0,
      inProgress: 0,
      total: 0,
      overdue: 0,
    });
    mocks.get.mockResolvedValue({ data: { unreadCount: 0 } });

    const wrapper = wrapperFor(queryClient);
    renderHook(() => useStaffTaskCounts(), { wrapper });
    renderHook(() => useUnreadBlogPosts(), { wrapper });

    await waitFor(() => {
      expect(mocks.staffCounts).toHaveBeenCalledTimes(1);
      expect(mocks.get).toHaveBeenCalledWith('/blog-posts/unread/count');
    });
  });
});
