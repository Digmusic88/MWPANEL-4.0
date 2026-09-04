import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  beginLogout,
  isPublicAuthRequest,
  resetLoggingOutFlag,
} from '../apiClient';

describe('apiClient authentication boundary', () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockReset();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetLoggingOutFlag();
  });

  it('distinguishes public session operations from protected API requests', () => {
    expect(isPublicAuthRequest('/auth/login', 'post')).toBe(true);
    expect(isPublicAuthRequest('/auth/logout', 'post')).toBe(true);
    expect(isPublicAuthRequest('/auth/refresh', 'post')).toBe(true);
    expect(isPublicAuthRequest('/staff/tasks/my-counts', 'get')).toBe(false);
  });

  it('cancels protected polling once logout has actually started', async () => {
    const adapter = vi.fn();
    apiClient.defaults.adapter = adapter as any;
    beginLogout();

    await expect(
      apiClient.get('/staff/tasks/my-counts'),
    ).rejects.toMatchObject({ code: 'ERR_CANCELED' });
    expect(adapter).not.toHaveBeenCalled();
  });

  it('still allows refresh-token revocation while logout is in progress', async () => {
    const adapter = vi.fn().mockImplementation(async config => ({
      data: { status: 'ok' },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    apiClient.defaults.adapter = adapter as any;
    beginLogout();

    await expect(apiClient.post('/auth/logout', { refreshToken: 'token' })).resolves.toMatchObject({
      data: { status: 'ok' },
    });
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('normalizes the legacy blog alias before applying the session guard', async () => {
    const adapter = vi.fn().mockImplementation(async config => ({
      data: [],
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    apiClient.defaults.adapter = adapter as any;

    await apiClient.get('/blog/posts?status=published');

    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].url).toBe(
      '/blog-posts?status=published',
    );
  });
});
