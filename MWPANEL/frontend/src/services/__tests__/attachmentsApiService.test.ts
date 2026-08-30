import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../apiClient';
import AttachmentsApiService from '../attachmentsApiService';

vi.mock('../apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

describe('AttachmentsApiService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('consulta la estructura mediante el endpoint real con taskId en la ruta', async () => {
    const structure = {
      currentFolder: { id: 'root', name: 'Archivos', type: 'folder' },
      folders: [],
      breadcrumb: [],
      permissions: {},
    };
    (apiClient.get as any).mockResolvedValue({ data: structure });

    await expect(
      AttachmentsApiService.getFolderStructure('6af65f45-6268-4d07-9447-c18f6ac915ab'),
    ).resolves.toEqual(structure);
    expect(apiClient.get).toHaveBeenCalledWith(
      '/attachments/folders/6af65f45-6268-4d07-9447-c18f6ac915ab',
    );
  });

  it('codifica el id y añade path sin recuperar el contrato antiguo por query', async () => {
    (apiClient.get as any).mockResolvedValue({
      data: { currentFolder: {}, folders: [], breadcrumb: [], permissions: {} },
    });

    await AttachmentsApiService.getFolderStructure('task/id', 'Material docente');
    expect(apiClient.get).toHaveBeenCalledWith(
      '/attachments/folders/task%2Fid?path=Material+docente',
    );
  });
});
