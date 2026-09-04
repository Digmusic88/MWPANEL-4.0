import { test } from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { IntegrationPrincipal } from "./integration-api-key.service";
import {
  boundedDateRange,
  TeacherIntegrationResourcesService,
  todayIsoInMadrid,
} from "./teacher-integration-resources.service";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PRINCIPAL: IntegrationPrincipal = {
  apiKeyId: "22222222-2222-4222-8222-222222222222",
  ownerUserId: USER_ID,
  email: "teacher@example.test",
  scopes: ["teacher_panel:read"],
  secretariaTeacherId: "33333333-3333-4333-8333-333333333333",
};

test("calcula el día predeterminado en la zona horaria de Madrid", () => {
  assert.equal(
    todayIsoInMadrid(new Date("2026-08-30T22:30:00Z")),
    "2026-08-31",
  );
});

test("sin secretaria.teachers devuelve unavailable y no consulta datos docentes", async () => {
  let queries = 0;
  const ds = {
    query: async () => {
      queries += 1;
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  const result: any = await service.listAll(
    { ...PRINCIPAL, secretariaTeacherId: null },
    {},
  );

  assert.equal(result.available, false);
  assert.equal(result.unavailableReason, "teacher_profile_not_mapped");
  assert.deepEqual(result.resources.agenda, []);
  assert.equal(queries, 0);
});

test("todos los providers atan sus consultas a secretaria.teachers.user_id", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  const result: any = await service.listAll(PRINCIPAL, {
    from: "2026-08-01",
    to: "2026-08-30",
    limit: 25,
  });

  assert.equal(result.available, true);
  assert.equal(calls.length, 9); // agenda(5) + task-records + groups + meetings + todo
  for (const call of calls) {
    assert.match(call.sql, /secretaria\.teachers/);
    assert.ok(call.params.includes(USER_ID));
  }
});

test("task-records usa el userId autenticado y nunca un teacherId del cliente", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  const response: any = await service.one("task-records", PRINCIPAL, {
    from: "2026-08-01",
    to: "2026-08-30",
    limit: 10,
  });

  assert.equal(response.resource, "task-records");
  assert.equal(calls[0].params[0], USER_ID);
  assert.match(calls[0].sql, /me\.user_id=\$1/);
  // Tras extender el alcance RGPD a profesores adicionales (Task 2), la
  // pertenencia se resuelve vía v_group_all_teachers en vez de comparar
  // directamente contra secretaria.groups.teacher_id.
  assert.match(calls[0].sql, /me\.id=vgt\.teacher_id/);
});

test("manifest publica ambos transportes de clave y solo recursos allowlisted", () => {
  const service = new TeacherIntegrationResourcesService({} as DataSource);
  const manifest: any = service.manifest(PRINCIPAL);

  assert.deepEqual(manifest.authentication.schemes, [
    "Authorization: Bearer <apiKey>",
    "X-API-Key: <apiKey>",
  ]);
  assert.deepEqual(
    manifest.resources.map((resource: any) => resource.name),
    ["agenda", "task-records", "groups", "meetings", "todo"],
  );
  assert.ok(manifest.resources.every((resource: any) => resource.available));
});

test("valida fechas, limita el rango y rechaza recursos no registrados", async () => {
  assert.throws(
    () =>
      boundedDateRange(
        { from: "2026-02-30", to: "2026-03-01" },
        "2026-01-01",
        "2026-01-02",
      ),
    BadRequestException,
  );
  assert.throws(
    () =>
      boundedDateRange(
        { from: "2025-01-01", to: "2026-02-01" },
        "2026-01-01",
        "2026-01-02",
      ),
    BadRequestException,
  );

  const service = new TeacherIntegrationResourcesService({
    query: async () => [],
  } as unknown as DataSource);
  await assert.rejects(
    () => service.one("families", PRINCIPAL, {}),
    NotFoundException,
  );
});

test("eventos del recurso de integración filtran por v_group_all_teachers", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  await service.one("agenda", PRINCIPAL, {});

  const eventsSql = calls[0].sql; // primera query del Promise.all de agenda(): events
  assert.match(
    eventsSql,
    /EXISTS \(\s*SELECT 1 FROM secretaria\.v_group_all_teachers vgt/,
  );
  assert.doesNotMatch(eventsSql, /g\.teacher_id=me\.id/);
});

test("clases del recurso de integración filtran por v_group_all_teachers", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  await service.one("agenda", PRINCIPAL, {});

  const classesSql = calls[1].sql; // segunda query del Promise.all de agenda(): classes
  assert.match(
    classesSql,
    /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=g\.id\s+JOIN me ON me\.id=vgt\.teacher_id/,
  );
  assert.doesNotMatch(classesSql, /JOIN me ON me\.id=g\.teacher_id/);
});

test("taskRecords del recurso de integración filtra por v_group_all_teachers", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  await service.one("task-records", PRINCIPAL, {});

  const sql = calls[0].sql;
  assert.match(
    sql,
    /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=g\.id\s+JOIN secretaria\.teachers me/,
  );
  assert.doesNotMatch(sql, /me\.id=g\.teacher_id/);
});

test("groups() del recurso de integración filtra por v_group_all_teachers", async () => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return [];
    },
  } as unknown as DataSource;
  const service = new TeacherIntegrationResourcesService(ds);

  await service.one("groups", PRINCIPAL, {});

  const sql = calls[0].sql;
  assert.match(
    sql,
    /JOIN secretaria\.v_group_all_teachers vgt ON vgt\.group_id=g\.id\s+JOIN secretaria\.teachers me/,
  );
  assert.doesNotMatch(sql, /me\.id=g\.teacher_id/);
});
