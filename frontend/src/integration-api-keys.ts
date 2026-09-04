export const INTEGRATION_API_KEYS_PATH = "/integrations/api-keys";

export interface TeacherIntegrationApiKey {
  id: string;
  name: string;
  purpose: string;
  prefix: string;
  scopes: string[];
  createdByPlatform: string;
  createdAt: string;
  lastUsedAt: string | null;
  lastUsedPlatform: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface CreatedTeacherIntegrationApiKey {
  apiKey: string;
  key: TeacherIntegrationApiKey;
}

export type IntegrationApiKeyStatus = "active" | "expired" | "revoked";

export function integrationApiKeyStatus(
  key: TeacherIntegrationApiKey,
  now = new Date(),
): IntegrationApiKeyStatus {
  if (key.revokedAt) return "revoked";
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= now.getTime()) {
    return "expired";
  }
  return key.active ? "active" : "revoked";
}

export function canManageIntegrationApiKeys(roles: string[]): boolean {
  return roles.includes("secretaria_teacher");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isKeyMetadata(value: unknown): value is TeacherIntegrationApiKey {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.prefix === "string" &&
    typeof value.active === "boolean"
  );
}

export function parseIntegrationApiKeyList(
  payload: unknown,
): TeacherIntegrationApiKey[] {
  if (!isObject(payload) || !Array.isArray(payload.data)) return [];
  return payload.data.filter(isKeyMetadata);
}

export function parseCreatedIntegrationApiKey(
  payload: unknown,
): CreatedTeacherIntegrationApiKey {
  if (
    !isObject(payload) ||
    typeof payload.apiKey !== "string" ||
    !payload.apiKey ||
    !isKeyMetadata(payload.key)
  ) {
    throw new Error("La respuesta no contiene la clave de integración creada");
  }
  return { apiKey: payload.apiKey, key: payload.key };
}
