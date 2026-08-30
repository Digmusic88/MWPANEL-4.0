import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../apiClient';
import { personalApiKeysService } from '../personalApiKeysService';
import { ApiKeySummary } from '@/types/personalApiKey';

vi.mock('../apiClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

const summary: ApiKeySummary = {
  id: 'key-1',
  name: 'Hermes del portátil',
  prefix: 'mw_live_',
  scopes: ['teacher:read:*'],
  createdAt: '2026-08-30T10:00:00.000Z',
  lastUsedAt: null,
  expiresAt: null,
  revokedAt: null,
};

describe('personalApiKeysService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lista las claves desde el envelope data', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { data: [summary] } });

    await expect(personalApiKeysService.list()).resolves.toEqual([summary]);
    expect(apiClient.get).toHaveBeenCalledWith('/integrations/api-keys');
  });

  it('crea una clave con el nombre indicado y devuelve el secreto de esa respuesta', async () => {
    const created = { apiKey: 'mw_secret_once', key: summary };
    vi.mocked(apiClient.post).mockResolvedValue({ data: created });

    await expect(
      personalApiKeysService.create('Hermes del portátil')
    ).resolves.toEqual(created);
    expect(apiClient.post).toHaveBeenCalledWith('/integrations/api-keys', {
      name: 'Hermes del portátil',
    });
  });

  it('revoca por id y acepta una respuesta sin cuerpo', async () => {
    vi.mocked(apiClient.delete).mockResolvedValue({ status: 204 });

    await expect(
      personalApiKeysService.revoke('key-1')
    ).resolves.toBeUndefined();
    expect(apiClient.delete).toHaveBeenCalledWith(
      '/integrations/api-keys/key-1'
    );
  });
});
