import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../apiClient';
import semanticService from '../semanticService';

vi.mock('../apiClient', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

describe('semanticService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('envía la paginación real al consultar el historial', async () => {
    (apiClient.get as any).mockResolvedValue({ data: { data: [], total: 0 } });

    await semanticService.getEvaluationHistory(3, 25);

    expect(apiClient.get).toHaveBeenCalledWith('/semantic-evaluation/history', {
      params: { page: 3, limit: 25 },
    });
  });

  it('no convierte una caída del historial o estadísticas en ceros ficticios', async () => {
    (apiClient.get as any).mockRejectedValue(new Error('offline'));

    await expect(semanticService.getEvaluationHistory()).rejects.toThrow('No se pudo cargar');
    await expect(semanticService.getUsageStats()).rejects.toThrow('No se pudieron cargar');
  });
});
