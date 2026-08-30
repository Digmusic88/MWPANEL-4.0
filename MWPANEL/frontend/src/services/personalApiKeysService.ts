import apiClient from './apiClient';
import {
  ApiKeySummary,
  CreateApiKeyResponse,
  ListApiKeysResponse,
} from '@/types/personalApiKey';

export const personalApiKeysService = {
  async list(): Promise<ApiKeySummary[]> {
    const response = await apiClient.get<ListApiKeysResponse>(
      '/integrations/api-keys'
    );
    return response.data.data;
  },

  async create(name: string): Promise<CreateApiKeyResponse> {
    const response = await apiClient.post<CreateApiKeyResponse>(
      '/integrations/api-keys',
      { name }
    );
    return response.data;
  },

  async revoke(id: string): Promise<void> {
    await apiClient.delete(`/integrations/api-keys/${id}`);
  },
};

export default personalApiKeysService;
