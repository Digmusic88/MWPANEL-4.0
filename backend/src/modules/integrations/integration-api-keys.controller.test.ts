import { test } from "node:test";
import assert from "node:assert/strict";
import { ForbiddenException } from "@nestjs/common";
import { IntegrationApiKeysController } from "./integration-api-keys.controller";
import { IntegrationApiKeyService } from "./integration-api-key.service";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const KEY_ID = "22222222-2222-4222-8222-222222222222";
const RAW = `mwpk_v1_${KEY_ID}_${"a".repeat(43)}`;
const METADATA = {
  id: KEY_ID,
  name: "Hermes portátil",
  purpose: "hermes",
  keyPrefix: `mwpk_v1_${KEY_ID}_`,
  scopes: ["teacher_panel:read"],
  createdByPlatform: "secretaria",
  createdAt: new Date("2026-08-30T10:00:00Z"),
  lastUsedAt: null,
  lastUsedPlatform: null,
  expiresAt: null,
  revokedAt: null,
  active: true,
  secretHash: "never-serialize-this",
};

test("GET y POST respetan el contrato HTTP compartido y nunca listan el secreto", async () => {
  const service = {
    listForTeacher: async () => [METADATA],
    createForTeacher: async () => ({ ...METADATA, key: RAW }),
  } as unknown as IntegrationApiKeyService;
  const controller = new IntegrationApiKeysController(service);
  const request = { user: { id: USER_ID, impersonatedBy: null } };

  const listed: any = await controller.list(request);
  assert.equal(listed.data[0].prefix, METADATA.keyPrefix);
  assert.equal(listed.data[0].keyPrefix, undefined);
  assert.equal(listed.data[0].apiKey, undefined);
  assert.equal(listed.data[0].secretHash, undefined);

  const created: any = await controller.create(request, {
    name: "Hermes portátil",
  } as any);
  assert.equal(created.apiKey, RAW);
  assert.equal(created.key.prefix, METADATA.keyPrefix);
  assert.equal(created.key.keyPrefix, undefined);
});

test("un token de impersonación no puede gestionar claves del profesor", async () => {
  const controller = new IntegrationApiKeysController(
    {} as IntegrationApiKeyService,
  );
  await assert.rejects(
    () =>
      controller.list({ user: { id: USER_ID, impersonatedBy: "admin-user" } }),
    ForbiddenException,
  );
});
