# Migraciones, despliegue y rollback

Este documento conserva el procedimiento reproducible y el acta técnica de la
ventana productiva del **2026-09-01**. **Esta actualización documental no
ejecutó sus órdenes ni actuó sobre servicios**: los resultados consignados son
las evidencias comunicadas por el equipo que operó la ventana. Toda futura
repetición debe volver a pasar por aprobación, backup verificado y doble
revisión.

## Acta de cierre productivo — 2026-09-01

- Backup previo:
  `/opt/mw-panel/backups/pre-academic-organization-20260901-160250.dump`,
  `12.052.505` bytes, SHA-256
  `df30bbc7141d07090d882c5e70558371a951bba58851e00dbce900335d64905d`;
  se verificó su restauración en una base temporal.
- Suites de release: MW Panel backend `240/240 suites`, `1400/1400 tests`;
  frontend académico `12/12`; Secretaría backend `92/92`; Secretaría frontend
  `11/11`.
- Núcleo idempotente y verificador con sus siete métricas a cero; backfill con
  `103` pertenencias inferidas, `18` incidencias en cuarentena y `0`
  proyecciones vigentes ausentes. Migraciones 047/048 y contratos conformes.
- La copia aislada `mw_academic_behavior_20260901_1628` pasó `12/12`
  aserciones conductuales con rollback limpio y dos carreras PostgreSQL reales:
  ambas esperaron `Lock`; snapshot rechazado con `23514` y pertenencia con
  `23P01`, una fila final en cada caso. El cleanup quedó limpio, el verificador
  posterior mantuvo siete métricas a cero y la copia fue eliminada
  (`remaining=0`) sin alterar producción ni backup.
- Sincronización docente: 6 ya enlazados; preview de 2 accionables y una única
  llamada `reconcile` con `succeeded = 2`; estado final `8/8` enlazados y `0`
  bloqueados. El curso 2026-2027 quedó enlazado por coincidencia exacta y su
  repetición fue idempotente.
- Rollover: 6 grupos base, 21 `subject_assignments`, 21
  `teaching_assignments` y 4 periodos; cero alumnos, membresías, sesiones o
  capacidades inseguras; `ready = true`, `safeDraft = true` y 2026-2027 activo
  como único curso actual.
- El primer `activate` respondió `500` por una operación TypeORM inválida. La
  transacción quedó íntegra; tras la corrección con QueryBuilder y una suite
  focal `35/35`, se desplegó
  `mw-panel_backend:academic-org-20260901-1618-02` y la activación respondió
  `200`.
- Los smokes productivos de roles e IDOR dieron los resultados esperados. Los
  servicios y el monitor quedaron activos y saludables. Cypress ejecutó el
  spec productivo `academic-organization.cy.ts`: `2/2` en 4 segundos, con
  escritorio y móvil táctil sin overflow global.

Los 18 casos legacy continúan aislados para decisión administrativa auditada.
No son un fallo técnico de la migración: el proceso se negó correctamente a
inventar una pertenencia ambigua y las 103 migradas tienen proyección completa.

## 1. Artefactos y orden lógico

| Orden | Artefacto | Naturaleza | Escritura de negocio |
|---:|---|---|---|
| 1 | `2026-09-01-academic-organization-core.sql` | DDL/DML de esquema `public`, idempotente, con `BEGIN/COMMIT` | No migra pertenencias; sí normaliza anclas legacy de horario y registra el ledger |
| 2 | `2026-09-01-academic-session-clock-times.sql` | DDL/backfill expand-compatible, idempotente | Copia horas legacy, hace canónico el intervalo y deja `timeSlotId` nullable |
| 3 | `2026-09-01-academic-session-clock-times.verify.sql` | Verificación read-only, `REPEATABLE READ` | Ninguna; comprueba columnas, constraints, triggers, índices e intervalos |
| 4 | `2026-09-01-academic-session-attendance.verify.sql` | Verificación read-only, `REPEATABLE READ` | Ninguna; aborta si faltan invariantes y emite siete métricas agregadas |
| 5 | `2026-09-01-academic-memberships.dry-run.sql` | Simulación con `BEGIN/ROLLBACK` | Ninguna persistente |
| 6 | `2026-09-01-academic-memberships.apply.sql` | Backfill idempotente con `BEGIN/COMMIT` | Inserta pertenencias deterministas, proyección legacy e incidencias |
| 7 | `migrations/047_teacher_replication_to_mwpanel.sql` | DDL de `secretaria`, idempotente; requiere transacción externa | No replica docentes; crea restricciones/auditoría/triggers |
| 8 | `migrations/048_unique_academic_year_mwpanel_link.sql` | DDL transaccional de `secretaria`, idempotente y bloqueante ante duplicados | Hace único y auditable el enlace de curso; no asigna enlaces |
| 9 | Backfill de docentes por API | Dry-run por defecto; `--apply` explícito | Puede crear perfil/ficha pública y enlace local, uno por transacción |

Artefactos de prueba destructiva que **nunca** se ejecutan sobre producción:

| Artefacto | Guard obligatorio | Garantía de limpieza |
|---|---|---|
| `2026-09-01-academic-organization.behavior.sql` | `current_database()` debe empezar por `mw_academic_behavior_` | Todas las filas sintéticas viven en una transacción con `ROLLBACK`; comprobación posterior de residuos |
| `backend/scripts/academic-organization-concurrency-check.js` | `DB_NAME` y la base conectada deben empezar por `mw_academic_behavior_` | Cleanup transaccional y conteo de residuos a cero |

El SQL del núcleo no forma parte del manifiesto
`operational-data-source.ts`; el propio fichero indica que no se use
`migration:run`. Inserta manualmente el registro
`AcademicOrganizationCore1793000000000` en `public.migrations`.

Las migraciones 047/048 tampoco las aplica TypeORM. La 047 depende de
`secretaria.fn_notify_change()` (migración 029) y de las tablas/columnas creadas
por las migraciones 007 y 011 de Secretaría. La 048 exige
`secretaria.fn_audit()` y la columna `academic_years.mwpanel_academic_year_id`.

## 2. Condiciones previas y criterio de no-go

Antes de reservar la ventana:

- No hay una migración distinta ejecutándose ni cierre académico en curso.
- Las cuatro aplicaciones compilan y sus suites aplicables pasan en artefactos
  de CI o un entorno aislado.
- `public.academic_audit_logs` y su trigger append-only existen; el núcleo los
  necesita.
- Existen `subject_assignments`, `subject_assignment_class_groups`,
  `subject_assignment_students`, `student_subject_assignments`,
  `schedule_sessions`, cursos, franjas y aulas.
- PostgreSQL permite `CREATE EXTENSION btree_gist` al rol de migración.
- Existe `secretaria.fn_notify_change()` y los enlaces
  `secretaria.teachers.user_id`/`mwpanel_teacher_id`.
- Existe `secretaria.fn_audit()` y no hay duplicados no nulos de
  `secretaria.academic_years.mwpanel_academic_year_id`.
- Se ha capturado la configuración real de `mw-panel-backend-prod` y
  `mw-secretaria-api`: image ID, command, usuario, puertos, red, mounts, restart
  policy, healthcheck y logging. La topología versionada advierte que Compose
  no representa completamente el servidor.
- Hay imágenes anteriores etiquetadas de forma inmutable y árboles frontend
  anteriores disponibles.
- El backup completo se ha listado con `pg_restore -l`.
- Las pruebas conductuales/concurrentes se reservan para una copia efímera cuyo
  nombre empiece por `mw_academic_behavior_`; una base sin ese prefijo debe ser
  rechazada por ambos scripts.

Es **no-go** si hay duplicados en los enlaces docentes, falta una dependencia,
el dry-run no cuadra, la cadena de auditoría ya está rota o no existe un método
probado de restauración. Los 18 casos ambiguos del snapshot auditado no se
inventan ni se fuerzan: la ventana productiva aceptó expresamente su cuarentena
y dejó su resolución como seguimiento administrativo, sin mezclarlos con las
103 pertenencias deterministas.

## 3. Backup compartido

La base contiene `public` y `secretaria`; un backup solo de Secretaría no basta
para esta release. En un directorio aprobado, cifrado y fuera de Git:

```bash
umask 077
docker exec mw-panel-db-prod pg_dump \
  -U mwpanel -d mwpanel -Fc --no-owner --no-acl \
  > mw-academic-pre-release.dump
pg_restore -l mw-academic-pre-release.dump > mw-academic-pre-release.catalog.txt
test -s mw-academic-pre-release.dump
test -s mw-academic-pre-release.catalog.txt
```

El catálogo puede archivarse como evidencia restringida. No se adjunta el dump
ni contenido de tablas a tickets o Git. Registrar fuera de este repositorio el
checksum, tamaño, hora, responsable y prueba de restauración más reciente.

La ventana del 2026-09-01 usó el siguiente artefacto, cuyo fichero y checksum se
verificaron y cuya restauración temporal terminó correctamente:

| Campo | Evidencia |
|---|---|
| Ruta | `/opt/mw-panel/backups/pre-academic-organization-20260901-160250.dump` |
| Tamaño | `12.052.505` bytes |
| SHA-256 | `df30bbc7141d07090d882c5e70558371a951bba58851e00dbce900335d64905d` |
| Restauración | Base temporal verificada antes del despliegue |

## 4. Preflight de esquema

Ejecutar consultas de solo lectura y guardar solo el resultado agregado:

```sql
SELECT current_setting('server_version_num')::int >= 150000 AS pg15_or_newer;
SELECT to_regclass('public.academic_audit_logs') IS NOT NULL AS audit_ready;
SELECT to_regclass('public.subject_assignments') IS NOT NULL AS groups_ready;
SELECT to_regclass('public.subject_assignment_students') IS NOT NULL AS roster_ready;
SELECT to_regclass('public.student_subject_assignments') IS NOT NULL AS legacy_ready;
SELECT to_regclass('public.schedule_sessions') IS NOT NULL AS schedule_ready;
SELECT to_regclass('public.academic_calendar') IS NOT NULL AS academic_calendar_ready;
SELECT to_regclass('public.attendance_session_records') IS NOT NULL AS session_attendance_ready;
SELECT to_regprocedure('secretaria.fn_notify_change()') IS NOT NULL AS notify_ready;
SELECT to_regprocedure('secretaria.fn_audit()') IS NOT NULL AS secretaria_audit_ready;
```

Comprobar también la cadena con un admin de MW Panel:

```text
GET /api/evaluations/audit-log/verify
esperado: { "valid": true, "total": <conteo> }
```

No copiar filas del libro de auditoría.

## 5. Aplicar el núcleo

El fichero ya abre y confirma su propia transacción:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-organization-core.sql
```

Para habilitar duraciones libres, después del núcleo y antes de desplegar el
escritor nuevo se aplica y verifica el intervalo canónico:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-session-clock-times.sql

docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-session-clock-times.verify.sql
```

El rollback SQL
`2026-09-01-academic-session-clock-times.rollback.sql` solo es válido antes de
crear intervalos libres. Se bloquea deliberadamente si una sesión o excepción
ya no puede representarse exactamente con su franja legacy; en ese caso el
rollback seguro es de código/frontend y un *forward-fix*, sin truncar horarios.

Ejecutar después el verificador read-only del núcleo; aborta si faltan
columnas, constraints, índices, triggers o consistencia histórica y solo
devuelve siete métricas agregadas:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-session-attendance.verify.sql
```

La primera métrica es el inventario de registros por sesión y puede ser mayor
que cero; las seis métricas de anomalías deben ser cero.

Verificación mínima, solo agregados/metadatos:

```sql
SELECT to_regclass('public.teaching_assignments') IS NOT NULL AS assignments;
SELECT to_regclass('public.subject_group_memberships') IS NOT NULL AS memberships;
SELECT to_regclass('public.schedule_session_exceptions') IS NOT NULL AS schedule_exceptions;
SELECT to_regclass('public.uq_schedule_session_added_occurrence_active') IS NOT NULL
  AS unique_added_occurrence_ready;
SELECT to_regclass('public.attendance_session_records') IS NOT NULL AS session_attendance;
SELECT to_regclass('public.academic_calendar') IS NOT NULL AS academic_calendar;
SELECT to_regclass('public.academic_command_idempotency') IS NOT NULL AS idempotency;
SELECT to_regclass('public.academic_outbox_events') IS NOT NULL AS outbox;
SELECT to_regclass('public.academic_audit_contexts') IS NOT NULL AS audit_context;
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'notifications'
     AND column_name = 'sourceEventId'
) AS notification_source_ready;
SELECT to_regclass('public.uq_notifications_academic_source_recipient') IS NOT NULL
  AS notification_dedupe_ready;
SELECT to_regclass('public.uq_academic_calendar_active_event') IS NOT NULL
  AS academic_calendar_dedupe_ready;
SELECT EXISTS (
  SELECT 1 FROM pg_constraint
   WHERE conrelid = 'public.academic_outbox_events'::regclass
     AND conname = 'chk_academic_outbox_status'
     AND pg_get_constraintdef(oid) LIKE '%dead_letter%'
) AS outbox_dead_letter_ready;
SELECT count(*)::int AS attendance_without_snapshot
 FROM public.attendance_session_records
 WHERE "occurrenceStartTime" IS NULL OR "occurrenceEndTime" IS NULL
    OR "occurrenceClassroomId" IS NULL OR "occurrenceTimezone" IS NULL
    OR "responsibleTeacherIds" IS NULL;
SELECT count(*) = 1 AS ledger_ok
  FROM public.migrations
 WHERE timestamp = 1793000000000
   AND name = 'AcademicOrganizationCore1793000000000';
```

`attendance_without_snapshot` debe ser cero. El núcleo aborta si una ejecución
anterior dejó filas de asistencia por sesión sin snapshot: no se rellena con el
horario vigente porque eso falsificaría el contexto histórico. La tabla diaria
legacy `attendance_records` no se modifica ni se migra en este paso.

Volver a ejecutar el núcleo en el entorno de ensayo forma parte de la prueba de
idempotencia, no de la rutina de producción. En producción solo se repite tras
diagnosticar una interrupción y demostrar el estado transaccional.

La ventana del 2026-09-01 consignó una repetición productiva excepcional,
controlada y aprobada para confirmar la idempotencia del núcleo. Las siete
métricas agregadas del verificador quedaron a cero. La prueba previa de rollback
había terminado exacta y la restauración temporal del backup de la ventana se
verificó antes de abrir. Esta excepción no autoriza futuras repeticiones sin el
diagnóstico y la aprobación anteriores, ni equivale a *fault injection* de
todos los comandos de negocio.

## 6. Dry-run y backfill de pertenencias

### 6.1 Simulación

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-memberships.dry-run.sql
```

El dry-run y la aplicación productiva del 2026-09-01 informaron:

| Métrica | Valor observado |
|---|---:|
| `deterministic_memberships` | 103 |
| `quarantined_ambiguous` | 18 |
| `simulated_membership_rows` | 103 |
| `simulated_legacy_roster_rows` | 103 |
| `simulated_open_issues` | 18 |

La lectura productiva aceptada es **103 pertenencias migradas de forma
determinista e inferida y 18 casos en cuarentena**. No son constantes
universales para otra base; cualquier repetición debe volver a demostrar esta
igualdad:

```text
filas legacy = deterministas + ambiguas
deterministas = pares deterministas presentes en historial temporal
deterministas = pares deterministas presentes en la proyección vigente
```

El fichero termina con `ROLLBACK`. Tras ejecutarlo no deben haber aumentado las
filas persistentes con fuente `legacy_student_subject_assignment` ni las
incidencias.

### 6.2 Aplicación

Solo tras aprobar las cifras:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-memberships.apply.sql
```

El backfill:

- compara profesor, asignatura, grupo base y curso;
- inserta solo coincidencias de candidato único;
- infiere `effectiveFrom` desde el inicio del curso y marca `isInferred = true`;
- usa `(source, sourceRecordId)` para repetición segura;
- inserta el mismo par grupo/alumno en `subject_assignment_students` con
  `ON CONFLICT DO NOTHING`;
- pone cero o múltiples candidatos en
  `academic_membership_migration_issues` sin escoger arbitrariamente.

El backfill productivo se verificó con 103 pertenencias inferidas, 18
incidencias en cuarentena y cero pertenencias vigentes sin proyección de roster.
Su estabilidad ante una segunda ejecución se había demostrado en predeploy; no
se atribuye aquí una segunda aplicación a producción. El acta conserva solo
agregados, nunca la identidad de los alumnos.

```sql
SELECT count(*) AS inferred
  FROM public.subject_group_memberships
 WHERE source = 'legacy_student_subject_assignment';

SELECT count(*) AS open_issues
  FROM public.academic_membership_migration_issues
 WHERE "sourceTable" = 'student_subject_assignments' AND status = 'open';

SELECT count(*) AS missing_roster_projection
  FROM public.subject_group_memberships m
  LEFT JOIN public.subject_assignment_students sas
    ON sas."subjectAssignmentId" = m."subjectAssignmentId"
   AND sas."studentId" = m."studentId"
 WHERE m.source = 'legacy_student_subject_assignment'
   AND m.status = 'active' AND m."effectiveTo" IS NULL
   AND sas."studentId" IS NULL;
```

`missing_roster_projection` debe ser cero. Resolver una incidencia requiere un
procedimiento de negocio auditado que todavía no ofrece esta pantalla; no se
cambia su estado ni se inserta una pertenencia manual sin ese procedimiento.

## 7. Migración 047 de Secretaría

### 7.1 Preflight

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-secretaria/scripts/teacher-replication-preflight.sql
```

La primera consulta debe devolver cero duplicados. La segunda clasifica fichas
y contiene UUID pseudónimos; su salida completa se mantiene en evidencia de
acceso restringido. En el acta general solo se guardan conteos por estado y
`affected_groups` agregado, nunca IDs, nombres o correos.

### 7.2 Aplicación atómica

El fichero 047 no incluye `BEGIN/COMMIT`; la decisión operativa es ejecutarlo
siempre dentro de una transacción externa en la misma conexión. Este wrapper
asegura rollback al primer error:

```bash
{
  printf 'BEGIN;\n'
  sed -n '1,$p' /opt/mw-secretaria/migrations/047_teacher_replication_to_mwpanel.sql
  printf '\nCOMMIT;\n'
} | docker exec -i mw-panel-db-prod \
      psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel
```

No ejecutar el fichero 047 directamente con autocommit. Verificar:

```sql
SELECT to_regclass('secretaria.teacher_replication_audit') IS NOT NULL AS audit_ready;

SELECT count(*) = 2 AS unique_constraints_ready
  FROM pg_constraint
 WHERE conrelid = 'secretaria.teachers'::regclass
   AND conname IN (
     'uq_secretaria_teachers_user_id',
     'uq_secretaria_teachers_mwpanel_teacher_id'
   );

SELECT count(*) = 2 AS audit_triggers_ready
  FROM pg_trigger
 WHERE tgrelid = 'secretaria.teacher_replication_audit'::regclass
   AND NOT tgisinternal
   AND tgname IN (
     'trg_teacher_replication_audit_immutable',
     'trg_notify_teacher_replication'
   );
```

La 047 no crea FK sobre los dos enlaces legacy; los estados `identity_missing`
y `link_conflict` siguen siendo parte del contrato defensivo.

La 047 se aplicó en producción mediante el wrapper transaccional y su contrato
terminó conforme, incluidos los dos triggers esperados. La repetición sin
duplicar objetos se había acreditado en predeploy; no se atribuye una segunda
aplicación a la ventana productiva.

### 7.3 Backfill docente por API

El script lee el JWT desde fichero para no exponerlo al historial del shell. El
modo por defecto solo previsualiza:

```bash
MW_REPLICATION_TOKEN_FILE=/run/secrets/mw-admin.jwt \
  node /opt/mw-secretaria/scripts/reconcile-teachers-to-mwpanel.mjs
```

Solo una aprobación separada autoriza escritura:

```bash
MW_REPLICATION_TOKEN_FILE=/run/secrets/mw-admin.jwt \
  node /opt/mw-secretaria/scripts/reconcile-teachers-to-mwpanel.mjs --apply
```

No registrar el token, el contenido del fichero ni respuestas por docente. El
acta conserva `candidates`, `actionable`, `blocked`, `succeeded` y `failed`.

En la ventana había 6 docentes ya enlazados. El preview clasificó 2 como
accionables y una única llamada controlada a `reconcile` terminó con
`succeeded = 2`; el estado final fue `8/8` enlazados y `0` bloqueados. Una
futura ejecución exige otro preview y otra aprobación; estos conteos no
autorizan repetir el lote a ciegas.

## 8. Migración 048: enlace único y auditado de curso

El fichero 048 incluye `BEGIN/COMMIT`. Antes de aplicarlo, comprobar solo
conteos agregados y metadatos:

```sql
SELECT count(*)::int AS duplicated_public_year_links
  FROM (
    SELECT mwpanel_academic_year_id
      FROM secretaria.academic_years
     WHERE mwpanel_academic_year_id IS NOT NULL
     GROUP BY mwpanel_academic_year_id HAVING count(*) > 1
  ) duplicated;
SELECT to_regprocedure('secretaria.fn_audit()') IS NOT NULL AS audit_function_ready;

SELECT NOT EXISTS (
  SELECT 1
    FROM pg_trigger t
   WHERE t.tgrelid = 'secretaria.academic_years'::regclass
     AND t.tgname = 'trg_audit_academic_years'
     AND NOT t.tgisinternal
     AND NOT (
       t.tgenabled <> 'D'
       AND t.tgfoid = to_regprocedure('secretaria.fn_audit()')
       AND pg_get_triggerdef(t.oid) ILIKE '% AFTER %'
       AND pg_get_triggerdef(t.oid) ILIKE '% INSERT %'
       AND pg_get_triggerdef(t.oid) ILIKE '% UPDATE %'
       AND pg_get_triggerdef(t.oid) ILIKE '% DELETE %'
       AND pg_get_triggerdef(t.oid) ILIKE '% FOR EACH ROW %'
     )
) AS existing_trigger_compatible;
```

Los resultados deben ser `0`, `true` y `true`. La 048 no sustituye un trigger
homónimo incompatible; si la tercera comprobación falla es no-go y debe
corregirse mediante una migración revisada. Aplicar solo en la ventana aprobada:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-secretaria/migrations/048_unique_academic_year_mwpanel_link.sql
```

Verificar metadatos, no filas:

```sql
SELECT to_regclass('secretaria.uq_secretaria_academic_years_mwpanel') IS NOT NULL
  AS unique_link_ready;
SELECT count(*) = 1 AS audited_link_ready
  FROM pg_trigger t
 WHERE t.tgrelid = 'secretaria.academic_years'::regclass
   AND t.tgname = 'trg_audit_academic_years'
   AND NOT t.tgisinternal
   AND t.tgenabled <> 'D'
   AND t.tgfoid = 'secretaria.fn_audit()'::regprocedure
   AND pg_get_triggerdef(t.oid) ILIKE '% AFTER %'
   AND pg_get_triggerdef(t.oid) ILIKE '% INSERT %'
   AND pg_get_triggerdef(t.oid) ILIKE '% UPDATE %'
   AND pg_get_triggerdef(t.oid) ILIKE '% DELETE %'
   AND pg_get_triggerdef(t.oid) ILIKE '% FOR EACH ROW %';
```

La migración no elige ni cambia enlaces: la operación administrativa mantiene
la regla de coincidencia exacta de nombre+fechas. El trigger reutiliza
`secretaria.fn_audit()` para INSERT/UPDATE/DELETE. La 048 quedó aplicada en
producción con índice, trigger y contrato conformes. Después, el curso
2026-2027 se enlazó por coincidencia exacta; la repetición devolvió el replay
idempotente esperado y no produjo un segundo enlace.

## 9. Despliegue de aplicación

El control de activación es la **registration de rutas y la versión de código
desplegada**, no un feature flag de runtime. La ventana del 2026-09-01 siguió
este orden, que se conserva para futuras sustituciones:

1. Compilar/probar y etiquetar imágenes nuevas sin sobrescribir las vivas.
2. Backup completo y migraciones de las secciones anteriores.
3. Smoke de la imagen nueva de MW Panel en nombre/puerto temporal, con la misma
   red y configuración necesaria; comprobar `/api/health/status`.
4. Smoke de Secretaría; sin token,
   `/api/secretaria/auth/me` debe devolver `401`.
5. Detener temporalmente solo el monitor que pudiera recrear
   `mw-panel-backend-prod`.
6. Sustituir **solo** `mw-panel-backend-prod`; esperar salud y probar que las
   rutas académicas sin token devuelven `401`.
7. Sustituir **solo** `mw-secretaria-api`; esperar salud y comprobar que las
   rutas de réplica sin token devuelven `401`.
8. Publicar el frontend MW Panel mediante directorio de release y rename
   atómico de `/opt/mw-panel/frontend-dist`; conservar el anterior. Antes del
   intercambio, copiar al directorio nuevo —sin sobrescribir los artefactos de
   la release— los assets con hash de la versión pública anterior. Así, una
   pestaña que ya tuviera cargado el índice antiguo puede completar sus imports
   dinámicos durante la ventana de transición. Verificar después que los assets
   referenciados tanto por el índice nuevo como por el anterior responden `200`
   con MIME JavaScript/CSS, nunca con el fallback HTML de la SPA.
9. Publicar Secretaría de la misma manera en
   `/opt/mw-secretaria/frontend-dist` si la release incluye su UI.
10. Reactivar el monitor de MW Panel y abrir la ventana de observación.

Durante la activación del curso, la primera imagen devolvió `500` porque
TypeORM recibió una operación de actualización inválida. La transacción no dejó
ningún curso parcialmente activado. Se corrigió el comando con QueryBuilder,
se ejecutaron `35/35` pruebas focales del módulo y se construyó la imagen
`mw-panel_backend:academic-org-20260901-1618-02`. Tras sustituir únicamente el
backend afectado, `activate` devolvió `200`; el monitor se reactivó y los
servicios terminaron saludables.

No usar `docker compose up/down/restart`, `systemctl restart mw-panel`, scripts
históricos de rebuild o un reinicio de Nginx. La guía de despliegue encontrada
advierte que pueden abarcar servicios fuera de esta release o reconstruir una
topología que no coincide con la viva.

### Aislamiento estricto de Cambridge Mocks

Durante toda la release:

- no ejecutar acciones sobre `cambridge-mocks-app`;
- no leer/escribir/copiar su SQLite ni tocar
  `/opt/cambridge-mocks-prod` o `/opt/mw-panel/cambridge-mocks-data`;
- no cambiar mounts de esa base, aunque el contenedor de Secretaría tenga uno
  en su configuración actual; se preserva exactamente y no se usa en esta
  funcionalidad;
- no ejecutar endpoints de sincronización de Mocks;
- no modificar/reloadear el virtual host, certificados o upstream de Mocks;
- no usar healthchecks globales que incluyan acciones sobre Mocks; las
  comprobaciones se dirigen solo a PostgreSQL, MW Panel y Secretaría.

La réplica docente y la organización académica no dependen de Cambridge Mocks.
Cualquier necesidad de tocarlo cancela esta ventana y se convierte en otra
release.

## 10. Smoke posterior

Antes del cutover, una imagen aislada en red interna sin salida contra un clon
PostgreSQL 15 ya había dado: health `200`; summary propio de
admin/profesor/alumno/familia `200`; familia ajena `403`; calendario de profesor
`200` y de alumno `403`; asignaciones docentes de alumno `403`; y
summary/asistencia/calendario sin autenticación `401`.

Después del despliegue se repitieron los smokes de autorización por roles e
IDOR en producción y todos devolvieron el resultado esperado. La salud de MW
Panel, Secretaría y el monitor quedó activa/healthy. El smoke acredita acceso y
aislamiento básicos; no equivale a inyectar fallos entre todos los pasos del
outbox o a agotar todas las carreras posibles.

El E2E de navegador real se ejecutó contra
`https://plataforma.mundoworld.school`:

| Campo | Evidencia |
|---|---|
| Spec | `frontend/cypress/e2e/academic-organization/academic-organization.cy.ts` |
| Resultado | `2/2`, 4 segundos; sin overflow global |
| Captura escritorio | `frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-2026-2027.png` — `1280×720`, `254.922` bytes, SHA-256 `3c54fce5088157f903705cf309bd00f753cff7e2960a3621489adf5201a035bb` |
| Captura móvil táctil | `frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-mobile-390x844.png` — viewport lógico `390×844`, PNG resultante `390×720`, `59.428` bytes, SHA-256 `294a686334aac27c085f57b4887db0155092a0d64c67af9d7b4c3ffcf80ba0ec` |

La captura muestra el selector `2026-2027 (actual)`, 21 asignaciones, 21 grupos
docentes, cero pertenencias activas, cero sesiones y 18 incidencias de migración
en el aviso de resolución manual. No contiene el detalle personal de esas
incidencias.

Sin exponer credenciales en la consola compartida:

- salud de ambos backends;
- `401` en rutas protegidas sin token;
- admin: carga resumen, crea una operación sintética únicamente en staging y
  verifica replay con la misma clave;
- profesor: solo ve sus autorizaciones y botones permitidos;
- estudiante/familia de prueba sintética: no ven roster ajeno;
- conflicto de alumno/profesor/aula bloqueado; conflicto autorizado visible;
- transferencia con aprobación, stale preview y concurrencia;
- lifecycle: suspensión con dependencias bloqueada, finalización tras cierres y
  archivo lógico sin `DELETE`;
- lote de 1–100 con rollback total al introducir un caso no accionable;
- `academic_calendar`: una entrada activa `holiday`/`no_classes` con
  `affectsClasses = true` elimina la ocurrencia; otro tipo y `calendar_events`
  por sí solos no lo hacen;
- asistencia diaria legacy continúa legible; asistencia por sesión guarda y
  corrige con snapshot/version sin alterar contexto histórico;
- evento `academic_updated` solo después del commit;
- fallo sintético del outbox llega a `dead_letter` al intento 10; la limpieza
  solo elimina `processed` de más de 90 días;
- `GET /api/evaluations/audit-log/verify` devuelve `valid = true`;
- réplica docente: preview no escribe, retry confirmado devuelve
  `replayed = true`;
- enlace de curso en staging: coincidencia única exacta devuelve `linked` y su
  repetición `already_linked`, sin aceptar un UUID público desde el cliente;
- conteos de backfill/proyección/incidencias coinciden con el acta.
- índice/trigger 048 presentes y sin enlaces públicos duplicados.

### 10.1 Rollover y activación del curso

La ejecución productiva sobre 2026-2027 devolvió:

| Métrica | Valor |
|---|---:|
| Grupos base | 6 |
| `subjectAssignments` | 21 |
| `teachingAssignments` | 21 |
| Periodos de evaluación | 4 |
| Alumnos copiados | 0 |
| Pertenencias copiadas | 0 |
| Sesiones copiadas | 0 |
| Asignaciones sin autorización | 0 |
| Grupos/autorizaciones/capacidades inseguras | 0 |

El readiness posterior fue `ready = true` y `safeDraft = true`. Después del
*forward-fix* descrito en la sección 9, la activación respondió `200` y
2026-2027 quedó como único curso actual. La estructura clonada permanece en
estado de borrador seguro; la activación del año no concede capacidades ni
matricula alumnado.

### 10.2 Prueba conductual y concurrencia sobre copia aislada

Después del cierre funcional se creó la copia efímera de la base productiva
`mw_academic_behavior_20260901_1628`. Los dos artefactos validaron el nombre por
prefijo antes de aceptar escrituras sintéticas.

El SQL
`backend/src/database/migrations-sql/2026-09-01-academic-organization.behavior.sql`
emitió `academic_behavior_passed=12`. Cubrió alta válida, corrección de estado,
snapshot inmutable, pertenencia requerida, contexto común por ocurrencia, fecha
dentro del curso, docentes existentes, FK compuesta, exclusión temporal y
`RESTRICT` del docente. Su transacción terminó en `ROLLBACK` y la comprobación
posterior emitió `academic_behavior_rollback=clean`.

El script
`backend/scripts/academic-organization-concurrency-check.js` abrió conexiones
competidoras y observó:

```text
attendance_race_wait=Lock
attendance_race_rejected=23514 rows=1
membership_race_wait=Lock
membership_race_rejected=23P01 rows=1
concurrency_cleanup=clean
```

Después se ejecutó de nuevo el verificador: sus siete métricas quedaron a cero.
La copia temporal fue eliminada y la comprobación final devolvió `remaining=0`.
Ni la base de producción ni
`/opt/mw-panel/backups/pre-academic-organization-20260901-160250.dump` se
alteraron durante estas pruebas.

## 11. Rollback por fase

### 11.1 Antes de cualquier dato nuevo

Si solo se aplicó el núcleo y todas sus tablas están vacías, puede ejecutarse:

```bash
docker exec -i mw-panel-db-prod \
  psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel \
  < /opt/mw-panel/backend/src/database/migrations-sql/2026-09-01-academic-organization-core.rollback.sql
```

El script aborta si detecta datos. También se niega a restaurar la unicidad
legacy del horario si ya existen series válidas que colisionarían.

Si la 047 se aplicó pero `teacher_replication_audit` está vacía y no se replicó
nada, una reversión de DDL puede revisarse y ejecutarse transaccionalmente. No
se automatiza dentro de este runbook porque las restricciones únicas pueden
haber empezado a proteger otros escritores.

### 11.2 Después de backfill o primeras mutaciones

No ejecutar el rollback destructivo del núcleo. Procedimiento:

1. Retirar el frontend nuevo mediante rename al árbol anterior.
2. Restaurar la imagen backend MW Panel anterior; esto elimina la registration
   de rutas/escritores nuevos.
3. Si procede, restaurar imagen/frontend anterior de Secretaría.
4. Conservar todas las tablas nuevas, auditorías, enlaces y proyecciones; el
   código anterior las ignora.
5. Diagnosticar y desplegar un *forward-fix* que añada otra transición auditada.

No existe un feature flag académico de runtime en el código inspeccionado. La
mención a “feature flag” del comentario del rollback SQL se interpreta como
desactivar por despliegue/registration de rutas, que es la decisión adoptada.

### 11.3 Réplica docente con datos

Después de una réplica exitosa:

- se conserva `secretaria.teacher_replication_audit` y sus triggers;
- no se borra `public.teachers` ni `public.user_profiles`;
- no se limpia `mwpanel_teacher_id` automáticamente;
- no se cambia el rol de `public.users`;
- un enlace incorrecto se corrige caso a caso con autorización y nueva
  evidencia, no eliminando auditoría.

Si la 048 ya protegió enlaces de curso, no retirar índice ni trigger después de
que exista un enlace o auditoría relacionada. Una discrepancia se corrige con
otra operación administrativa auditada. Solo podría revisarse una reversión de
DDL antes de cualquier enlace/cambio y dentro de una transacción aprobada; este
runbook no automatiza esa retirada.

### 11.4 Restauración completa

Restaurar el dump completo solo es aceptable si se puede descartar **toda**
escritura posterior al backup en la base compartida y se coordinan ambos
sistemas. Una vez reabierta la plataforma, un restore completo perdería datos
ajenos a esta funcionalidad y deja de ser un rollback válido.

## 12. Cierre de ventana

La ventana del 2026-09-01 cerró con suites, migraciones, contratos, smokes,
salud y monitor conformes. Se verificó la restauración temporal del backup y se
conservó el artefacto previo según la política operativa. Para cualquier futura
ventana, no eliminar imágenes anteriores, árboles frontend ni backup hasta:

- completar pruebas y observación;
- reconciliar conteos de outbox sin filas permanentemente `processing`;
- verificar la cadena académica;
- revisar errores de réplica por código agregado;
- aceptar o planificar todas las incidencias de migración;
- confirmar que no hubo ninguna acción sobre Cambridge Mocks.

El único trabajo de datos abierto por esta migración son las 18 incidencias
legacy ambiguas. Quedaron planificadas como resolución administrativa
controlada; no requieren rollback, no afectan las 103 pertenencias migradas y
no alteran el estado saludable de los servicios.
