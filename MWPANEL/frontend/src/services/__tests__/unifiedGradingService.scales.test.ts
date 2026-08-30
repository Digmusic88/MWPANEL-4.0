import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../apiClient';
import { unifiedGradingService } from '../unifiedGradingService';

vi.mock('../apiClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const scale = {
  name: 'Escala 0-20',
  type: 'numeric' as const,
  description: 'Escala original del profesor',
  minValue: 0,
  maxValue: 20,
  steps: [
    { min: 0, max: 9, label: 'Insuficiente' },
    { min: 10, max: 20, label: 'Superado' },
  ],
};

describe('unifiedGradingService custom scales', () => {
  beforeEach(() => vi.clearAllMocks());

  it('actualiza la escala conservando su rango original', async () => {
    (apiClient.patch as any).mockResolvedValue({
      data: { success: true, scale: { id: 'scale-1', ...scale } },
    });

    await unifiedGradingService.updateCustomScale('scale-1', scale);

    expect(apiClient.patch).toHaveBeenCalledWith(
      '/unified-grading-production/scales/scale-1',
      expect.objectContaining({ minValue: 0, maxValue: 20 }),
    );
  });

  it('desactiva la escala mediante su UUID real', async () => {
    (apiClient.delete as any).mockResolvedValue({ data: { success: true } });

    await unifiedGradingService.deleteCustomScale('4a57f1ee-8404-4b41-9372-b85780ea037a');

    expect(apiClient.delete).toHaveBeenCalledWith(
      '/unified-grading-production/scales/4a57f1ee-8404-4b41-9372-b85780ea037a',
    );
  });

  it('envía el contrato real de conversión y conserva el valor original', async () => {
    (apiClient.post as any).mockResolvedValue({
      data: {
        originalValue: 15,
        originalScale: 'numeric_10',
        convertedValue: 75,
        convertedScale: 'standard',
      },
    });
    const request = { value: 15, fromScale: 'standard' as const, toScale: 'numeric_10' as const };

    await unifiedGradingService.convertGrade(request);

    expect(apiClient.post).toHaveBeenCalledWith('/unified-grading-production/convert', request);
  });

  it('envuelve correctamente las conversiones masivas', async () => {
    (apiClient.post as any).mockResolvedValue({
      data: { totalProcessed: 1, successful: 1, failed: 0, results: [] },
    });
    const requests = [{ value: 15, fromScale: 'standard' as const, toScale: 'numeric_10' as const }];

    await unifiedGradingService.batchConvertGrades(requests);

    expect(apiClient.post).toHaveBeenCalledWith('/unified-grading-production/batch-convert', {
      conversions: requests,
    });
  });
});
