import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../useAuth';
import { useAuthStore } from '@/store/authStore';

vi.mock('@/store/authStore', () => ({
  useAuthStore: vi.fn(),
}));

describe('useAuth', () => {
  beforeEach(() => vi.clearAllMocks());

  it('expone únicamente el estado autenticado del store central', () => {
    const user = { id: 'u1', email: 'student@example.test', role: 'student' };
    vi.mocked(useAuthStore).mockReturnValue({
      user,
      isAuthenticated: true,
      isLoading: false,
      accessToken: 'access-token',
    } as any);

    const { result } = renderHook(() => useAuth());
    expect(result.current).toEqual({
      user,
      isAuthenticated: true,
      isLoading: false,
      accessToken: 'access-token',
    });
  });

  it('no conserva datos de una sesión cerrada', () => {
    vi.mocked(useAuthStore).mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      accessToken: null,
    } as any);

    const { result } = renderHook(() => useAuth());
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('propaga el estado de carga durante la recuperación de sesión', () => {
    vi.mocked(useAuthStore).mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: true,
      accessToken: null,
    } as any);

    const { result } = renderHook(() => useAuth());
    expect(result.current.isLoading).toBe(true);
  });
});
