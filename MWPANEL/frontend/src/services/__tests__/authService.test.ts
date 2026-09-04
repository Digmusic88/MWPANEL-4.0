import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiClientMock } = vi.hoisted(() => ({
  apiClientMock: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock('../apiClient', () => ({
  apiClient: apiClientMock,
}));

import { authService, isUsableRefreshToken } from '../authService';

const jwtWithExpiry = (expirySeconds: number) => {
  const payload = btoa(JSON.stringify({ exp: expirySeconds }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
};

describe('authService.getCurrentUser', () => {
  beforeEach(() => {
    apiClientMock.get.mockReset();
  });

  it('validates the current identity against the authenticated backend', async () => {
    const user = { id: 'user-1', email: 'student@school.test', role: 'student' };
    apiClientMock.get.mockResolvedValue({ data: user });

    await expect(authService.getCurrentUser()).resolves.toEqual(user);
    expect(apiClientMock.get).toHaveBeenCalledWith('/auth/me');
  });

  it('does not fall back to locally persisted identity when validation fails', async () => {
    apiClientMock.get.mockRejectedValue(new Error('unauthorized'));

    await expect(authService.getCurrentUser()).rejects.toThrow('unauthorized');
  });
});

describe('authService.logout', () => {
  beforeEach(() => {
    apiClientMock.post.mockReset();
  });

  it('does not call the backend without a usable refresh token', async () => {
    await authService.logout(undefined);
    await authService.logout('not-a-jwt');
    await authService.logout(jwtWithExpiry(Math.floor(Date.now() / 1000) - 1));

    expect(apiClientMock.post).not.toHaveBeenCalled();
  });

  it('revokes a non-expired refresh token through the public logout endpoint', async () => {
    const token = jwtWithExpiry(Math.floor(Date.now() / 1000) + 60);
    apiClientMock.post.mockResolvedValue({ data: undefined });

    expect(isUsableRefreshToken(token)).toBe(true);
    await authService.logout(token);

    expect(apiClientMock.post).toHaveBeenCalledWith('/auth/logout', {
      refreshToken: token,
    });
  });
});
