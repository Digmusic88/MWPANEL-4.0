import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTEGRATION_API_KEYS_PATH,
  canManageIntegrationApiKeys,
  integrationApiKeyStatus,
  parseCreatedIntegrationApiKey,
  parseIntegrationApiKeyList,
} from '../src/integration-api-keys.ts';

const metadata = {
  id: '2f6c2a5f-d8b0-46b8-a539-588a48803e11',
  name: 'Hermes portátil',
  purpose: 'hermes',
  prefix: 'mwpk_v1_2f6c2a5f-',
  scopes: ['teacher_panel:read'],
  createdByPlatform: 'secretaria',
  createdAt: '2026-08-30T10:00:00.000Z',
  lastUsedAt: null,
  lastUsedPlatform: null,
  expiresAt: null,
  revokedAt: null,
  active: true,
};

test('usa el contrato compartido de claves de integración', () => {
  assert.equal(INTEGRATION_API_KEYS_PATH, '/integrations/api-keys');
  assert.deepEqual(parseIntegrationApiKeyList({ data: [metadata] }), [metadata]);
});

test('permite la vista a profesores puros e híbridos, pero no a gestión sin rol docente', () => {
  assert.equal(canManageIntegrationApiKeys(['secretaria_teacher']), true);
  assert.equal(canManageIntegrationApiKeys(['secretaria_admin', 'secretaria_teacher']), true);
  assert.equal(canManageIntegrationApiKeys(['secretaria_admin', 'direccion']), false);
});

test('descarta metadatos incompletos al listar', () => {
  assert.deepEqual(parseIntegrationApiKeyList({ data: [metadata, { id: 'incompleta' }] }), [metadata]);
  assert.deepEqual(parseIntegrationApiKeyList({}), []);
});

test('conserva la clave en claro solo desde la respuesta de creación', () => {
  const ephemeralApiKey = ['mwpk', 'v1', 'clave-efimera-de-prueba'].join('_');
  const created = parseCreatedIntegrationApiKey({ apiKey: ephemeralApiKey, key: metadata });
  assert.equal(created.apiKey, ephemeralApiKey);
  assert.deepEqual(created.key, metadata);
});

test('rechaza respuestas de creación sin clave en claro', () => {
  assert.throws(() => parseCreatedIntegrationApiKey({ key: metadata }), /no contiene la clave/i);
});

test('distingue una clave caducada de una revocada', () => {
  const now = new Date('2026-08-30T12:00:00.000Z');
  assert.equal(integrationApiKeyStatus(metadata, now), 'active');
  assert.equal(integrationApiKeyStatus({
    ...metadata,
    active: false,
    expiresAt: '2026-08-29T12:00:00.000Z',
  }, now), 'expired');
  assert.equal(integrationApiKeyStatus({
    ...metadata,
    active: false,
    revokedAt: '2026-08-28T12:00:00.000Z',
  }, now), 'revoked');
});
