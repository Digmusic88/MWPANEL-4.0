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

import { authService } from '../authService';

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
