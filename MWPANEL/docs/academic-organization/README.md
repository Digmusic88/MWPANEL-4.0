# Organización académica e integración con Secretaría

Documentación técnica y operativa del estado del código inspeccionado el
**1 de septiembre de 2026** en:

- MW Panel: `/opt/mw-panel`.
- Secretaría: `/opt/mw-secretaria`.

Esta carpeta describe la implementación y el cierre de su despliegue en
producción el **1 de septiembre de 2026**. La actualización de los documentos
no ejecutó comandos ni modificó servicios: las ejecuciones productivas que se
indican proceden del acta técnica comunicada y de sus evidencias restringidas.

## Estado productivo al corte

La release desplegada contiene los contratos canónicos de ciclo de vida,
lotes de pertenencias, calendario lectivo, outbox con *dead letter* y asistencia
por sesión. Se mantiene expresamente la asistencia diaria legacy: no se migra,
reescribe ni elimina. La nueva asistencia por sesión vive en otro agregado y
congela el contexto efectivo de la ocurrencia para conservar historia.

El cierre productivo comunicado queda resumido así:

- **Backup restaurable:**
  `/opt/mw-panel/backups/pre-academic-organization-20260901-160250.dump`,
  `12.052.505` bytes, SHA-256
  `df30bbc7141d07090d882c5e70558371a951bba58851e00dbce900335d64905d`;
  su restauración temporal fue verificada antes de abrir la plataforma.
- **Calidad de los artefactos:** MW Panel backend `240/240 suites` y
  `1400/1400 tests`; frontend académico `12/12`; Secretaría backend `92/92` y
  frontend `11/11`. La corrección final del módulo de cursos/rollover quedó
  además `35/35` antes de construir la imagen productiva definitiva.
- **Esquema y datos:** núcleo aplicado con repetición idempotente; las siete
  métricas del verificador quedaron a cero. El backfill produjo 103
  pertenencias deterministas inferidas, 18 incidencias ambiguas en cuarentena
  y cero proyecciones de roster ausentes. Las migraciones 047/048 y sus
  contratos quedaron conformes en producción.
- **Conducta y concurrencia PostgreSQL:** sobre la copia aislada
  `mw_academic_behavior_20260901_1628`, protegida por el prefijo
  `mw_academic_behavior_`, el SQL conductual pasó `12/12` y confirmó rollback
  limpio. Dos carreras reales esperaron `Lock`: el snapshot competidor fue
  rechazado con `23514` y la pertenencia competidora con `23P01`; cada caso dejó
  una única fila y el cleanup terminó limpio. El verificador posterior volvió a
  dar siete métricas a cero. La copia se eliminó (`remaining=0`) y ni producción
  ni el backup fueron modificados por estas pruebas.
- **Integración con Secretaría:** 6 docentes ya estaban enlazados; un preview
  identificó 2 accionables y una única llamada controlada a `reconcile` terminó
  con `succeeded = 2`. El estado posterior fue `8/8` enlazados y cero bloqueos.
  El curso 2026-2027 quedó enlazado por coincidencia exacta y la repetición
  devolvió el resultado idempotente esperado.
- **Rollover 2026-2027:** se clonaron 6 grupos base, 21 grupos/asignaciones de
  materia, 21 autorizaciones docentes y 4 periodos. La postcondición confirmó
  cero alumnos, pertenencias, sesiones o capacidades inseguras;
  `ready = true` y `safeDraft = true`. El curso se activó como único curso
  actual.
- **Incidencia cerrada durante la ventana:** el primer `activate` devolvió `500`
  por una operación TypeORM inválida; la transacción permaneció íntegra y no
  dejó activación parcial. Se corrigió mediante QueryBuilder, la suite focal
  pasó `35/35`, se publicó
  `mw-panel_backend:academic-org-20260901-1618-02` y la activación respondió
  `200`.
- **Operación:** los smokes productivos de roles e IDOR devolvieron todos los
  códigos esperados. Cypress ejecutó el spec real
  `frontend/cypress/e2e/academic-organization/academic-organization.cy.ts`
  contra `https://plataforma.mundoworld.school`: `2/2` en 4 segundos, en
  escritorio `1280×720` y móvil táctil con viewport lógico `390×844`, sin
  overflow global. La
  [captura de escritorio](../../frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-2026-2027.png)
  muestra 2026-2027 como actual, 21 asignaciones, 21 grupos, cero pertenencias,
  cero sesiones y el aviso controlado de 18 incidencias. Los servicios y el
  monitor quedaron activos y saludables.

Los **18 casos legacy ambiguos** permanecen en cuarentena para resolución
administrativa auditada. Es una cola de decisión controlada: no produjo datos
inventados, proyecciones ausentes ni fallo técnico del despliegue, y no impide
la operación segura de los 103 casos deterministas. Es el único pendiente del
cierre documental.

## Decisión de arquitectura

La organización académica del colegio pertenece a `public.*` y la administra
MW Panel. Secretaría no es una segunda fuente de grupos, horarios o
pertenencias escolares.

El límite entre sistemas es el siguiente:

- `public.users`, `public.user_profiles` y `public.teachers` son la identidad y
  ficha docente escolar canónicas.
- `public.subject_assignments` conserva sus identificadores y sigue siendo el
  agregado canónico de grupo/asignatura que consumen cuaderno,
  calificaciones y expediente.
- `public.subject_group_memberships` pasa a ser la fuente temporal canónica de
  pertenencia del alumnado; `public.subject_assignment_students` queda como
  proyección de compatibilidad del roster actual.
- `public.schedule_sessions`, ampliada con recurrencia, y
  `public.schedule_session_exceptions` son la fuente del horario académico.
- `public.academic_calendar` decide si una fecha es lectiva: el motor suprime
  docencia solo para entradas activas `holiday`/`no_classes` con
  `affectsClasses = true`; `calendar_events` conserva la comunicación general
  y no altera por sí solo la docencia.
- `public.attendance_records` conserva la asistencia diaria legacy.
  `public.attendance_session_records` registra por separado la asistencia de
  una ocurrencia y su snapshot histórico de hora, aula, zona y docentes
  efectivos.
- `secretaria.teachers` sigue siendo la ficha operativa del docente de la
  academia. Sus campos `user_id` y `mwpanel_teacher_id` son enlaces, no una
  copia canónica de la identidad escolar.
- `secretaria.groups` y el resto de la organización de academia continúan en
  su dominio y no sustituyen a `public.subject_assignments`.
- La réplica docente de la migración 047 va de Secretaría a MW Panel solo para
  **garantizar** `public.user_profiles`/`public.teachers` a partir de una
  identidad pública ya vinculada y válida. Nunca crea `public.users`, cambia
  roles ni resuelve enlaces ambiguos.

## Mapa de lectura

1. [Arquitectura, modelo, servicios, rutas y permisos](arquitectura-y-contratos.md)
2. [Flujos, conflictos, recurrencia, concurrencia e historial](integridad-y-flujos.md)
3. [Migraciones, despliegue y rollback](migraciones-despliegue-rollback.md)
4. [Manual de Administración](manual-administracion.md)
5. [Manual del profesorado](manual-profesorado.md)
6. [Evidencias de release y seguimiento controlado](pruebas-evidencias-riesgos.md)

## Reglas operativas no negociables

- No escribir organización escolar en `secretaria.*`.
- No borrar ni recrear `subject_assignments` durante una transferencia.
- Toda mutación académica debe llevar motivo, actor, control de concurrencia e
  idempotencia cuando la ruta lo exige.
- Una previsualización nunca autoriza a confirmar datos que ya han cambiado:
  se vuelven a calcular impacto, hash y versiones dentro de la transacción.
- Después del primer dato creado por la nueva funcionalidad, el rollback es de
  aplicación y posterior *forward-fix*; no se destruye el esquema ni el
  historial.
- La release queda estrictamente limitada a MW Panel, Secretaría y PostgreSQL.
  No se reinicia, reconstruye, remonta ni modifica Cambridge Mocks, su SQLite,
  su contenedor, su virtual host ni sus certificados.
- Logs, tickets y evidencias solo contienen métricas agregadas, códigos e
  identificadores sintéticos. No se copian nombres, correos, tokens, motivos
  reales ni otros datos personales.

## Fuentes de código principales

- [Módulo backend](../../backend/src/modules/academic-organization/academic-organization.module.ts)
- [Controlador REST](../../backend/src/modules/academic-organization/academic-organization.controller.ts)
- [Cliente frontend](../../frontend/src/services/academicOrganizationService.ts)
- [Pantalla compartida](../../frontend/src/pages/shared/AcademicOrganizationPage.tsx)
- [SQL del núcleo](../../backend/src/database/migrations-sql/2026-09-01-academic-organization-core.sql)
- [Verificador SQL de asistencia por sesión](../../backend/src/database/migrations-sql/2026-09-01-academic-session-attendance.verify.sql)
- [Prueba conductual SQL aislada](../../backend/src/database/migrations-sql/2026-09-01-academic-organization.behavior.sql)
- [Prueba de concurrencia PostgreSQL](../../backend/scripts/academic-organization-concurrency-check.js)
- [Asistencia por sesión](../../backend/src/modules/academic-organization/services/academic-session-attendance.service.ts)
- [Contrato de calendario lectivo](../../backend/src/modules/academic-organization/dto/academic-calendar.dto.ts)
- [Controlador de calendario lectivo](../../backend/src/modules/academic-organization/academic-calendar.controller.ts)
- [Réplica docente en MW Panel](../../backend/src/modules/teachers/services/secretaria-teacher-replication.service.ts)
- [Enlace exacto de curso en Secretaría](../../../mw-secretaria/backend/src/modules/catalog/academic-year-link.service.ts)
- [Migración 047 de Secretaría](../../../mw-secretaria/migrations/047_teacher_replication_to_mwpanel.sql)
- [Migración 048 de Secretaría](../../../mw-secretaria/migrations/048_unique_academic_year_mwpanel_link.sql)
