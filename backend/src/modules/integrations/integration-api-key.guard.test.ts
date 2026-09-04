import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { IntegrationApiKeyGuard } from "./integration-api-key.guard";
import {
  IntegrationApiKeyService,
  IntegrationPrincipal,
} from "./integration-api-key.service";

const RAW = `mwpk_v1_11111111-1111-4111-8111-111111111111_${"a".repeat(43)}`;
const PRINCIPAL: IntegrationPrincipal = {
  apiKeyId: "11111111-1111-4111-8111-111111111111",
  ownerUserId: "22222222-2222-4222-8222-222222222222",
  email: "teacher@example.test",
  scopes: ["teacher_panel:read"],
  secretariaTeacherId: "33333333-3333-4333-8333-333333333333",
};

function contextFor(request: any): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function guardWithCapture(seen: string[]) {
  const service = {
    authenticate: async (raw: string) => {
      seen.push(raw);
      return PRINCIPAL;
    },
  } as unknown as IntegrationApiKeyService;
  return new IntegrationApiKeyGuard(service);
}

test("acepta X-API-Key y adjunta el principal resuelto", async () => {
  const seen: string[] = [];
  const guard = guardWithCapture(seen);
  const request: any = { method: "GET", headers: { "x-api-key": RAW } };

  assert.equal(await guard.canActivate(contextFor(request)), true);
  assert.deepEqual(seen, [RAW]);
  assert.deepEqual(request.integrationPrincipal, PRINCIPAL);
});

test("acepta Authorization Bearer con el mismo contrato", async () => {
  const seen: string[] = [];
  const guard = guardWithCapture(seen);
  const request: any = {
    method: "HEAD",
    headers: { authorization: `Bearer ${RAW}` },
  };

  assert.equal(await guard.canActivate(contextFor(request)), true);
  assert.deepEqual(seen, [RAW]);
});

test("rechaza métodos de escritura antes de validar la clave", async () => {
  const seen: string[] = [];
  const guard = guardWithCapture(seen);

  await assert.rejects(
    () =>
      guard.canActivate(
        contextFor({ method: "POST", headers: { "x-api-key": RAW } }),
      ),
    ForbiddenException,
  );
  assert.deepEqual(seen, []);
});

test("rechaza cabeceras ambiguas y claves desmesuradas", async () => {
  const guard = guardWithCapture([]);
  await assert.rejects(
    () =>
      guard.canActivate(
        contextFor({
          method: "GET",
          headers: { authorization: `Bearer ${RAW}`, "x-api-key": `${RAW}x` },
        }),
      ),
    UnauthorizedException,
  );
  await assert.rejects(
    () =>
      guard.canActivate(
        contextFor({
          method: "GET",
          headers: { "x-api-key": "x".repeat(161) },
        }),
      ),
    UnauthorizedException,
  );
});
