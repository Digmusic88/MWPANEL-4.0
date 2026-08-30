export interface ApiKeySummary {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface ListApiKeysResponse {
  data: ApiKeySummary[];
}

export interface CreateApiKeyResponse {
  apiKey: string;
  key: ApiKeySummary;
}
