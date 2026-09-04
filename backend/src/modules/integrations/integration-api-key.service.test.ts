import { test } from "node:test";
import assert from "node:assert/strict";
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
  generateIntegrationApiKey,
  hashIntegrationApiKey,
  IntegrationApiKeyService,
  parseIntegrationApiKey,
  TEACHER_PANEL_READ_SCOPE,
} from "./integration-api-key.service";

const USER_ID = "11111111-1111-4111-8111-111111111111";

test("genera mwpk_v1 con 32 bytes aleatorios y conserva solo un SHA-256 utilizable", () => {
  const generated = generateIntegrationApiKey();
  const parsed = parseIntegrationApiKey(generated.raw);

  assert.ok(parsed);
  assert.equal(parsed.id, generated.id);
  assert.equal(parsed.secret.length, 43);
  assert.equal(generated.secretHash, hashIntegrationApiKey(generated.raw));
  assert.match(generated.secretHash, /^[0-9a-f]{64}$/);
  assert.equal(generated.keyPrefix, `mwpk_v1_${generated.id}_`);
  assert.ok(!generated.secretHash.includes(parsed.secret));
  assert.equal(parseIntegrationApiKey("mwpk_v1_invalida"), null);
});

test("createForTeacher acepta un users.role=teacher sin exigir public.teachers", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const manager = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("FROM public.users")) return [{ id: USER_ID }];
      if (sql.includes("count(*)::int")) return [{ n: 0 }];
      if (sql.includes("INSERT INTO public.integration_api_keys")) {
        return [
          {
            id: params[0],
            name: params[2],
            purpose: params[3],
            keyPrefix: params[5],
            scopes: params[6],
            createdByPlatform: params[7],
            createdAt: new Date(),
            lastUsedAt: null,
            lastUsedPlatform: null,
            expiresAt: null,
            revokedAt: null,
            active: true,
          },
        ];
      }
      return [];
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<any>) =>
      work(manager),
  } as unknown as DataSource;
  const service = new IntegrationApiKeyService(ds);

  const created = await service.createForTeacher(USER_ID, "Portátil Hermes");
  const insert = calls.find((call) =>
    call.sql.includes("INSERT INTO public.integration_api_keys"),
  )!;

  assert.equal(created.name, "Portátil Hermes");
  assert.match(created.key, /^mwpk_v1_/);
  assert.equal(insert.params[1], USER_ID);
  assert.equal(insert.params[4], hashIntegrationApiKey(created.key));
  assert.notEqual(insert.params[4], created.key);
  assert.deepEqual(insert.params[6], [TEACHER_PANEL_READ_SCOPE]);
  assert.ok(!calls.some((call) => call.sql.includes("public.teachers")));
});

test("createForTeacher serializa y limita a diez claves Hermes activas", async () => {
  const manager = {
    query: async (sql: string) => {
      if (sql.includes("FROM public.users")) return [{ id: USER_ID }];
      if (sql.includes("count(*)::int")) return [{ n: 10 }];
      return [];
    },
  };
  const ds = {
    transaction: async (work: (m: typeof manager) => Promise<any>) =>
      work(manager),
  } as unknown as DataSource;
  const service = new IntegrationApiKeyService(ds);

  await assert.rejects(
    () => service.createForTeacher(USER_ID),
    ConflictException,
  );
});

test("authenticate valida hash/scope y devuelve unavailable si falta el mapeo local", async () => {
  const generated = generateIntegrationApiKey();
  const calls: string[] = [];
  const ds = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes("FROM public.integration_api_keys")) {
        return [
          {
            id: generated.id,
            ownerUserId: USER_ID,
            secretHash: generated.secretHash,
            scopes: [TEACHER_PANEL_READ_SCOPE],
            email: "teacher@example.test",
          },
        ];
      }
      if (sql.includes("FROM secretaria.teachers")) return [];
      return [];
    },
  } as unknown as DataSource;
  const service = new IntegrationApiKeyService(ds);

  const principal = await service.authenticate(generated.raw);

  assert.equal(principal.ownerUserId, USER_ID);
  assert.equal(principal.secretariaTeacherId, null);
  const credentialLookup = calls.find((sql) =>
    sql.includes("FROM public.integration_api_keys"),
  )!;
  assert.match(credentialLookup, /revoked_at IS NULL/);
  assert.match(credentialLookup, /expires_at/);
  assert.match(credentialLookup, /u\."isActive"=true/);
  assert.match(credentialLookup, /u\.role::text='teacher'/);
  assert.ok(calls.some((sql) => sql.includes("secretaria.staff_roles")));
  assert.ok(calls.some((sql) => sql.includes("last_used_platform")));
});

test("authenticate rechaza otra clave aunque reutilice un id existente", async () => {
  const stored = generateIntegrationApiKey();
  const attacker = generateIntegrationApiKey();
  const tampered = `mwpk_v1_${stored.id}_${parseIntegrationApiKey(attacker.raw)!.secret}`;
  const ds = {
    query: async (sql: string) =>
      sql.includes("FROM public.integration_api_keys")
        ? [
            {
              id: stored.id,
              ownerUserId: USER_ID,
              secretHash: stored.secretHash,
              scopes: [TEACHER_PANEL_READ_SCOPE],
              email: "teacher@example.test",
            },
          ]
        : [],
  } as unknown as DataSource;
  const service = new IntegrationApiKeyService(ds);

  await assert.rejects(
    () => service.authenticate(tampered),
    UnauthorizedException,
  );
});
