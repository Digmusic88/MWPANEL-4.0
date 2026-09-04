import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_SESSION_ENDED_EVENT } from '../../services/apiClient';
import { useAuthStore } from '../authStore';

describe('authStore session expiry synchronization', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'teacher-1', role: 'teacher' } as any,
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      isAuthenticated: true,
      isLoading: false,
      savedAdminSession: null,
      isImpersonating: false,
    });
  });

  it('clears the live store when refresh exhaustion ends the session', () => {
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_ENDED_EVENT));

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.refreshToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });
});
