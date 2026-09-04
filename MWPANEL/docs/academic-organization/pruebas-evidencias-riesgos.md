# Evidencias de release y seguimiento controlado

## 1. Alcance y criterio de evidencia

Este plan valida conjuntamente la organización académica de MW Panel y la
réplica de profesorado desde Secretaría. Distingue tres estados para no
confundir presencia de código con comportamiento demostrado:

| Estado | Significado |
|---|---|
| Encontrado | Existe implementación o prueba en el árbol inspeccionado; no implica que se haya ejecutado |
| Ejecutado | Hay salida de una ejecución identificable, con commit/imagen y entorno |
| Pendiente | Falta ejecutar, corregir o aceptar expresamente antes de la apertura correspondiente |

La redacción de estos documentos no desplegó, no escribió en PostgreSQL y no
operó Cambridge Mocks. El equipo de release sí ejecutó y cerró la ventana de
producción del **2026-09-01**; los resultados de este documento proceden de su
acta y de artefactos restringidos. El detalle personal de datos migrados no se
incluye aquí.

## 2. Cobertura automatizada encontrada

### 2.1 MW Panel backend

El árbol actual contiene **80 casos efectivos** en 16 suites: 75 declaraciones
directas y cinco expansiones de dos `it.each`. La ejecución académica aislada
comunicada terminó `79/79` antes del último caso de defensa `reschedule`; ese
cierre posterior pasó en la ejecución focal `27/27` y la regresión completa
terminó `240/240 suites` y `1400/1400 tests`. Después del hallazgo durante
`activate`, la suite focal del módulo de cursos/rollover pasó `35/35` antes de
construir `mw-panel_backend:academic-org-20260901-1618-02`.

| Fichero | Casos | Cobertura principal |
|---|---:|---|
| `academic-calendar.controller.spec.ts` | 3 | Guards/roles y delegación de lectura, alta, edición y archivo del calendario canónico |
| `academic-organization.controller.attendance-access.spec.ts` | 4 | Guards y roles: lectura A/P/E/F y escritura limitada a A/P |
| `academic-organization.validation.spec.ts` | 3 | `ValidationPipe` local estricto, obligatorios ausentes y propiedades no declaradas |
| `academic-bulk-membership.service.spec.ts` | 1 | Rollback total del lote ante fallo intermedio |
| `academic-calendar.service.spec.ts` | 4 | Roles, transacción/auditoría/outbox, versión obsoleta y archivo sin `DELETE` |
| `academic-command-support.service.spec.ts` | 3 | Hash estable, orden de advisory locks, replay y reutilización incorrecta de clave |
| `academic-conflict-engine.service.spec.ts` | 10 | Solapamientos, A/B, calendario no lectivo, overrides, ambigüedad, ocurrencia efectiva, autorización y validación |
| `academic-lifecycle.service.spec.ts` | 2 | Dependencias al suspender autorización y precondición de archivo de grupo |
| `academic-organization.permissions.spec.ts` | 4 | Alcance familiar, capacidades, contexto y vínculo docente separado |
| `academic-outbox.processor.spec.ts` | 4 | Lease, notificación idempotente, dead letter al intento 10 y retención selectiva de 90 días |
| `academic-schedule-query.calendar.spec.ts` | 1 | Solo `holiday`/`no_classes` activos que afectan clases suprimen ocurrencias |
| `academic-schedule-query.occurrence.spec.ts` | 2 | Reprogramaciones duplicadas no colapsadas y excepción fuera de vigencia/curso |
| `academic-session-attendance.authorization.spec.ts` | 20 | No enumeración, alcance E/F, docentes efectivos/sustitutos, curso archivado/no actual, escritura por rol y destinatarios; incluye casos parametrizados |
| `academic-session-attendance.service.spec.ts` | 9 | Batch, versiones, stale sesión/grupo, snapshot efectivo, detalles, replay, destinatarios y no exposición |
| `academic-session-command.service.spec.ts` | 6 | Locks/repreview, zona, conflicto, sustituto asignado, aula alternativa activa y `replacementDate` duplicada |
| `academic-session-clock.spec.ts` | 8 | Normalización, compatibilidad legacy, horas libres, par obligatorio, cobertura de franjas contiguas, hash y rechazo de ancla/intervalo manipulados |
| `academic-transfer.concurrency.spec.ts` | 4 | Repreview, permisos de orígenes, contexto enriquecido e intervalos retroactivos |

La réplica docente en MW Panel añade siete casos: transacción completa sin
crear `public.users`, replay por correlación, rol incompatible sin cambios
parciales, respuesta sin nombres/correos, clasificación de estados, carrera
serializable y guard de rol `admin`.

Ejecución aislada reproducible:

```bash
cd /opt/mw-panel/backend
npm test -- --runInBand --no-cache \
  src/modules/academic-organization \
  src/modules/teachers/services/secretaria-teacher-replication.service.spec.ts
```

### 2.2 Clientes y proxy

- MW Panel frontend contiene diez casos del servicio: idempotencia/versiones,
  lifecycle, sesiones, docentes adicionales, batch, auditoría, clasificación
  de conflictos y uso exclusivo de las rutas del calendario canónico. Añade
  dos casos puros del panel de asistencia que verifican el payload de alta y
  corrección, incluidas `expectedSessionVersion` y `expectedGroupVersion`.
- Secretaría backend contiene tres casos del proxy docente y ocho del enlace
  de curso: seis del servicio de coincidencia/bloqueo/idempotencia y dos del
  controlador para rol exclusivo y ausencia de ID MW elegido por el cliente.
- El tablero flexible de MW Panel contiene 11 casos de componente: alturas
  proporcionales, carriles de solape, creación, recreos, lectura legacy,
  arrastre y resize por teclado, continuidad exacta y conservación de pausas.
- La línea temporal de Secretaría contiene 7 casos puros para 40/45/60
  minutos, continuidad `fin = inicio`, pausas reales, conversión vertical,
  movimiento, resize y validación al minuto. La evidencia Playwright controlada
  redujo el hueco artificial de 7 px a 0 px en `16:30–17:30` seguido de
  `17:30–18:30`; una pausa de 30 minutos conservó 33 px a 1,1 px/min.
- No se encontró una suite de componentes específica de
  `AcademicOrganizationPage`; el E2E productivo cubre la entrada y el estado
  administrativo de cierre, no todos los recorridos de formularios.

```bash
cd /opt/mw-panel/frontend
npm test -- --run \
  src/services/__tests__/academicOrganizationService.test.ts \
  src/components/teacher/__tests__/AcademicSessionAttendancePanel.test.ts
npm run build

cd /opt/mw-secretaria/backend
npm test
npm run build

cd /opt/mw-secretaria/frontend
npm test
npm run build
```

El test del backend de Secretaría compila y ejecuta todos los `*.test.js`
generados; debe hacerse en CI o workspace de prueba, no dentro del contenedor
de producción.

### 2.3 E2E de navegador en producción

Cypress ejecutó el spec
`frontend/cypress/e2e/academic-organization/academic-organization.cy.ts`
contra `https://plataforma.mundoworld.school`: `2/2` en 4 segundos. La captura
[academic-organization-admin-2026-2027.png](../../frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-2026-2027.png)
tiene resolución `1280×720`, tamaño `254.922` bytes y SHA-256
`3c54fce5088157f903705cf309bd00f753cff7e2960a3621489adf5201a035bb`.
Visualmente confirma 2026-2027 como curso actual, 21 asignaciones, 21 grupos,
cero pertenencias, cero sesiones y 18 incidencias de migración en cuarentena.
La segunda captura
[academic-organization-admin-mobile-390x844.png](../../frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-mobile-390x844.png)
tiene viewport lógico `390×844`, PNG resultante `390×720`, `59.428` bytes y SHA-256
`294a686334aac27c085f57b4887db0155092a0d64c67af9d7b4c3ffcf80ba0ec`;
el caso táctil verificó además la ausencia de overflow global.

### 2.4 Conducta y concurrencia con PostgreSQL real

Sobre la copia aislada de producción
`mw_academic_behavior_20260901_1628`, ambos artefactos exigieron que el nombre
comenzara por `mw_academic_behavior_`:

- `backend/src/database/migrations-sql/2026-09-01-academic-organization.behavior.sql`
  emitió `academic_behavior_passed=12`. Ejercitó alta válida, corrección de
  estado, snapshot inmutable, pertenencia requerida, contexto común por
  ocurrencia, fecha dentro del curso, docentes existentes, FK compuesta,
  exclusión temporal y `RESTRICT` de docente. Tras el `ROLLBACK` emitió
  `academic_behavior_rollback=clean`.
- `backend/scripts/academic-organization-concurrency-check.js` abrió
  transacciones competidoras reales. La carrera de snapshot esperó `Lock`,
  rechazó la segunda escritura con `23514` y dejó una fila; la carrera de
  pertenencia esperó `Lock`, rechazó con `23P01` y dejó una fila. El cleanup
  terminó limpio.

El verificador posterior devolvió sus siete métricas a cero. La copia temporal
fue eliminada (`remaining=0`) y ni producción ni el backup se modificaron.

## 3. Plan de aceptación por capas

### 3.1 Estática, compilación y esquema

1. Compilar backend y frontend de ambas aplicaciones desde el mismo commit que
   formará las imágenes.
2. Ejecutar lint y las suites anteriores sin actualizar snapshots.
3. Comparar entidades, SQL y consultas mediante un PostgreSQL 15 limpio.
4. Comprobar que todas las rutas académicas exigen JWT y que las mutaciones
   tienen guard de rol también en servicio, no solo en controlador.
5. Verificar que `Idempotency-Key` está permitido por el CORS del backend si el
   navegador y la API usan orígenes diferentes.

### 3.2 Migraciones y backfill

En una restauración aislada y anonimizada:

1. Ejecutar el núcleo; verificar tablas, constraints, trigger append-only,
   calendario lectivo, snapshot/trigger inmutable de asistencia por sesión,
   estado `dead_letter`, columna `notifications.sourceEventId`, índice de
   deduplicación y ledger. Confirmar que `attendance_records` legacy no cambia.
2. Volver a ejecutar el núcleo y demostrar que no duplica objetos ni ledger.
3. Ejecutar el dry-run; comprobar que termina con `ROLLBACK` y no cambia ningún
   conteo persistente.
4. Aplicar el backfill dos veces; demostrar igualdad entre deterministas,
   pertenencias temporales y proyección vigente, y estabilidad de incidencias.
5. Ejecutar el rollback del núcleo en una base sin datos y confirmar que
   funciona; insertar una fila sintética y demostrar que el mismo rollback se
   bloquea.
6. Ejecutar la 047 exclusivamente con el wrapper transaccional del runbook;
   provocar un fallo controlado en staging y comprobar rollback total.
7. Volver a ejecutar la 047 y verificar exactamente dos constraints y dos
   triggers no internos, sin duplicar la tabla de auditoría.
8. Preflight y ejecución transaccional de la 048: cero enlaces públicos
   duplicados, índice único parcial y exactamente un `trg_audit_academic_years`
   habilitado, `AFTER INSERT/UPDATE/DELETE FOR EACH ROW` y asociado a
   `secretaria.fn_audit()`.

Conteos agregados conservados en el cierre:

| Ejecución | Deterministas | Ambiguas | Proyecciones vigentes faltantes |
|---|---:|---:|---:|
| Primera aplicación predeploy | 103 | 18 | 0 |
| Segunda aplicación predeploy | 103 | 18 | 0 |
| Producción, 2026-09-01 | 103 | 18 | 0 |

Son 103 pertenencias migradas y 18 en cuarentena, con cero proyecciones
faltantes. La fila productiva acredita la aplicación; las cifras no son
constantes para otro snapshot. El acta general no debe contener los UUID ni las
identidades de las 18 incidencias. La cuarentena es el resultado seguro para
orígenes ambiguos y queda como resolución administrativa controlada, no como
fallo técnico de backfill.

### 3.3 Matriz de autorización API

Usar identidades sintéticas con un curso, dos grupos, dos docentes, dos
alumnos y una relación familiar controlada:

| Escenario | Resultado esperado |
|---|---|
| Admin consulta un curso | Todos los grupos y roster autorizado; permisos administrativos |
| Profesor titular con capacidad | Ve y puede mutar solo la capacidad concedida |
| Profesor titular sin capacidad | Ve el grupo; el botón no aparece y una llamada directa devuelve `403` |
| Co-docente/apoyo | Lectura del grupo; sin mutación por el mero hecho de ser co-docente |
| Profesor ajeno | No obtiene roster, preview ni mutación |
| Estudiante | Solo sus grupos/sesiones y su propia pertenencia |
| Familia vinculada | Solo el alumno seleccionado y vinculado |
| Familia no vinculada o sin selección | `403`, sin confirmar por diferencia de mensajes si el alumno existe |
| Admin de Secretaría sin rol público admin | MW Panel rechaza la réplica |
| Admin en ambos dominios | Puede previsualizar y confirmar la réplica |
| Rol de Secretaría distinto de `secretaria_admin` intenta enlazar curso | `403`; no se consulta ni cambia el enlace |
| `secretaria_admin` enlaza un curso con coincidencia única exacta | `linked`; repetir devuelve `already_linked`; el cliente nunca elige el UUID público |

En cada respuesta comprobar por lista de campos que E/F no reciben roster,
correo, nombre de otros alumnos, payload de auditoría ni detalles de conflicto
ajenos a su alcance.

El smoke productivo cubrió la matriz de roles e IDOR y todos los casos
devolvieron los códigos esperados. El E2E Cypress `2/2` confirmó además la
entrada administrativa real en escritorio y móvil. Las carreras concretas de
snapshot y pertenencia tienen evidencia separada en 2.4; no se infieren desde
estos smokes otros fallos inyectados que el acta no ejercitó.

### 3.4 Recurrencia y conflictos

La matriz mínima usa fechas cercanas a cambio de hora de Europa/Madrid y a los
límites del curso:

| Caso | Aserción |
|---|---|
| Semanal | Todas las semanas del día indicado; no exige ancla/paridad |
| Alterna A y alterna B | Series disjuntas respecto de la misma ancla del centro |
| Quincenal A y B | El formulario envía paridad y el backend aplica la misma separación de dos semanas |
| `one_off` | Solo `occurrenceDate`, dentro de vigencia |
| Intervalos contiguos | No hay conflicto |
| Solapamiento parcial | Conflicto de cada alumno/docente/aula compartido |
| Recurso fuera de su ventana efectiva | No genera conflicto |
| Cancelación | Elimina la ocurrencia original |
| Reprogramación/override/sustitución | Recalcula recursos y bloquea conflicto nuevo |
| Excepción autorizada exacta | El conflicto sigue visible, `authorized=true`, pero deja de bloquear |
| Excepción inventada, mismo grupo o fuera del curso | `400`/`409`, sin fila ni auditoría de éxito |
| Ventana mayor de 800 días | Error controlado y documentado |

### 3.5 Calendario y asistencia coexistente

| Caso | Aserción |
|---|---|
| `calendar_events` en festivo | No cambia por sí solo la ocurrencia académica |
| `academic_calendar`, `holiday`/`no_classes`, activo, `affectsClasses=true` | Suprime la ocurrencia base |
| Otro tipo de `academic_calendar`, aunque tenga `affectsClasses=true` | No suprime la ocurrencia base |
| Entrada lectiva editada por dos admins | La segunda versión obsoleta se rechaza sin auditoría de éxito |
| Archivo de entrada lectiva | `isActive=false`, versión incrementada, sin `DELETE` |
| Asistencia diaria legacy | Sigue legible/escribible por su flujo anterior; cero reescrituras del núcleo |
| Alta por sesión | Exige versiones de sesión/grupo; snapshot coincide con ocurrencia efectiva: hora, aula, zona y docentes efectivos |
| Corrección posterior a cambio de horario/grupo | Cambia estado/detalle/version; snapshot y contexto no cambian |
| Alumno/familia ajenos | No se revela existencia, calendario ni roster |
| Profesor sustituido/no vigente | Solo el docente efectivo de la fecha puede escribir |
| Curso archivado | Lectura histórica propia permitida; toda escritura bloqueada |
| Tabla con fila sin snapshot al migrar | El núcleo aborta; no reconstruye con horario actual |

La prueba SQL de 2.4 cerró la carencia conductual de esta capa: pasó `12/12`,
incluidos los constraints y triggers efectivos, y demostró rollback sin
residuos sobre la copia aislada.

### 3.6 Concurrencia, idempotencia e historia

Estas pruebas deben usar conexiones reales y barreras, no solo mocks:

1. Dos altas simultáneas del mismo alumno al mismo grupo: una transición
   efectiva, sin intervalos solapados ni duplicado en la proyección.
2. Transferencia contra una sesión/grupo editado después del preview:
   `STALE_TRANSFER_PREVIEW` o versión conflictiva, sin cambio parcial.
3. Dos sesiones que compiten por aula/docente/alumno: una se confirma y la otra
   se revalida y bloquea.
4. Misma clave y mismo cuerpo tras perder la respuesta: misma respuesta e IDs;
   misma clave con cuerpo distinto: `409`.
5. Rollback forzado después de comenzar el comando: sin idempotencia huérfana,
   auditoría, outbox, pertenencia ni proyección parcial.
6. Transferencia completada: ID de grupo estable; origen cerrado/rechazado,
   destino activo, mismo `transferId`, roster vigente correcto y cadena válida.
7. Crash del procesador tras reclamar: el lease vencido se recupera. Crash tras
   persistir notificación o emitir WebSocket: una notificación por destinatario,
   evento finalmente `processed` y como máximo invalidaciones repetidas.
8. Dos réplicas del mismo docente: un enlace y una ficha pública; la carrera
   devuelve resultado seguro/reintentable y la misma correlación hace replay.
9. Batch de 100 donde falla el último alumno: cero membresías, proyecciones,
   auditorías u outbox parciales.
10. Diez fallos controlados de outbox: estado final `dead_letter`; la limpieza
    de 90 días borra solo `processed`, nunca auditoría/notificaciones/dead
    letter; el resumen admin refleja el conteo y
    `ACADEMIC_OUTBOX_DEAD_LETTER`.

La ejecución con conexiones PostgreSQL reales ya demostró dos de estas barreras
en carrera: snapshot común (`Lock` → `23514`, una fila) y exclusión de
pertenencia (`Lock` → `23P01`, una fila). El cleanup fue limpio y el verificador
posterior quedó `7/7` a cero. Los restantes escenarios de la lista conservan su
valor como regresión/hardening; no se presentan como fallos productivos.

### 3.7 Interfaz y operación

- Los selectores mantienen el curso elegido y no mezclan solicitudes de otro
  curso.
- Cada grupo muestra nombre/asignatura y habilita alumnado/horario según sus
  permisos; una sesión muestra grupo, asignatura, franja y aula.
- Alterna y quincenal solicitan A/B; `one_off` solicita fecha; las fechas de
  vigencia respetan el curso.
- Preview, impacto, confirmación y error stale son comprensibles y no ocultan
  que se necesita aprobación.
- El manual administrativo y el de profesorado se recorren de principio a fin
  con tecnología asistiva y anchura móvil.
- Las notificaciones abren una vista autorizada; un usuario ya sin acceso no
  obtiene el recurso aunque conserve el aviso.

### 3.8 No regresión y aislamiento

1. Cuaderno, calificaciones, horarios y recursos siguen resolviendo el mismo
   `subjectAssignmentId` y el roster proyectado.
2. El rollover crea estructura de borrador sin alumnos, pertenencias ni
   sesiones.
3. Cada antigua ruta de escritura de asignaciones/agrupaciones/alumnado
   devuelve `410 LEGACY_ACADEMIC_WRITER_RETIRED`; ningún cliente, job o ruta
   alternativa alcanza los métodos legacy que quedan como código no invocado.
4. La cadena de auditoría es válida antes y después de cada escenario.
5. No se ejecuta ninguna operación, healthcheck global, sincronización, copia o
   consulta sobre Cambridge Mocks. La evidencia es el listado exacto de
   servicios/artefactos cambiados y debe excluir sus rutas, mounts y datos.

El rollover productivo satisfizo la aserción 2: 6 grupos base, 21
`subjectAssignments`, 21 `teachingAssignments` y 4 periodos; cero alumnos,
pertenencias, sesiones o capacidades inseguras; `ready = true` y
`safeDraft = true`. El primer `activate` falló con `500` sin romper la
transacción. La corrección QueryBuilder pasó `35/35`, se incorporó a
`mw-panel_backend:academic-org-20260901-1618-02` y el segundo intento respondió
`200`, dejando 2026-2027 como único curso actual.

## 4. Evidencia que debe conservar la release

Para cada ejecución registrar fuera de Git:

```text
ID de ejecución:
fecha/hora y zona:
entorno y PostgreSQL:
commit MW Panel / commit Secretaría:
digests de imágenes y releases frontend:
comando o caso:
resultado y duración:
conteos agregados:
enlace al log restringido:
responsable/revisor:
```

Artefactos mínimos:

- salida JUnit/CI de las suites y builds;
- catálogo y checksum del backup, más acta de restauración reciente;
- salida agregada del verificador de asistencia, preflight, dry-run, dos
  backfills y verificaciones 047/048;
- salida `12/12` y rollback limpio del SQL conductual, resultados agregados de
  ambas carreras, cleanup, verificador posterior y eliminación de la copia;
- resultados de la matriz de roles, concurrencia y E2E con IDs sintéticos;
- conteos del outbox por estado, notificaciones deduplicadas y cadena de
  auditoría válida;
- lista de contenedores/artefactos realmente sustituidos y confirmación
  explícita de que Cambridge Mocks no se tocó;
- decisión firmada sobre cada incidencia/riesgo abierto.

No se archivan tokens, cookies, dumps, payloads del outbox, nombres, correos,
texto de auditoría, UUID de personas ni capturas con datos reales. Los logs se
redactan en origen; no basta con ocultarlos después en el informe.

## 5. Evidencia disponible al corte documental

| Evidencia | Estado al corte |
|---|---|
| Backup productivo previo | `/opt/mw-panel/backups/pre-academic-organization-20260901-160250.dump`; `12.052.505` bytes; SHA-256 `df30bbc7141d07090d882c5e70558371a951bba58851e00dbce900335d64905d`; restauración temporal verificada |
| MW Panel backend completo | `240/240 suites`, `1400/1400 tests`; imagen final `mw-panel_backend:academic-org-20260901-1618-02` desplegada |
| Corrección focal de cursos/rollover | `35/35`; QueryBuilder sustituye la operación TypeORM inválida detectada durante `activate` |
| MW Panel frontend académico | `12/12`; frontend desplegado y ejercitado por Cypress real |
| Secretaría backend/frontend | Backend `92/92`; frontend `11/11`; artefactos desplegados |
| Núcleo y asistencia por sesión | Aplicación productiva idempotente; las siete métricas del verificador quedaron a cero; asistencia diaria legacy conservada |
| SQL conductual sobre copia aislada | `academic_behavior_passed=12`; alta/corrección, snapshot, pertenencia, contexto, curso, docentes, FK, exclusión y `RESTRICT` conformes; `academic_behavior_rollback=clean` |
| Concurrencia PostgreSQL real | Snapshot: `Lock` → `23514`, una fila. Pertenencia: `Lock` → `23P01`, una fila. Cleanup limpio |
| Aislamiento posterior | Verificador `7/7` a cero; copia `mw_academic_behavior_20260901_1628` eliminada (`remaining=0`); producción y backup sin cambios |
| Backfill de pertenencias | 103 deterministas inferidas, 18 ambiguas en cuarentena, cero proyecciones vigentes ausentes |
| Migraciones Secretaría 047/048 | Aplicadas en producción; constraints, índices, contratos y triggers conformes |
| Sincronización docente | 6 ya enlazados; preview de 2 accionables; una llamada `reconcile` con `succeeded=2`; estado final `8/8` enlazadas y cero bloqueadas |
| Enlace del curso 2026-2027 | Coincidencia exacta aplicada; repetición idempotente confirmada |
| Rollover 2026-2027 | 6 grupos base, 21 asignaciones/grupos de materia, 21 autorizaciones y 4 periodos; cero alumnos, pertenencias, sesiones o capacidades inseguras; `ready=true`, `safeDraft=true` |
| Activación del curso | Primer intento `500` con rollback transaccional íntegro; tras el *forward-fix*, `200` y 2026-2027 quedó como único curso actual |
| Roles e IDOR | Smokes productivos con todos los resultados esperados |
| E2E Cypress productivo | Spec `academic-organization.cy.ts`, `2/2` en 4 segundos: escritorio `1280×720` y móvil táctil con viewport lógico `390×844`, sin overflow global; capturas y hashes registrados en 2.3 |
| Operación posterior | Servicios y monitor activos y saludables |
| Seguimiento de datos | Los 18 casos legacy permanecen en cuarentena administrativa controlada; no son un fallo técnico ni afectan a las 103 migradas |

## 6. Correcciones ya incorporadas

Estas cuestiones no deben volver a copiarse como riesgos abiertos; se mantienen
como pruebas de regresión:

- alterna y quincenal envían `weekParity`, conservando el inicio como ancla;
- grupos exponen `teachingAssignmentId`/permisos y sesiones exponen los nombres
  y campos planos consumidos por la pantalla;
- las excepciones de conflicto validan grupos distintos, mismo curso, vigencia,
  recurso activo, ausencia de duplicado y solapamiento real;
- solo se acepta `Europe/Madrid` en los comandos horarios;
- el backfill actualiza también `subject_assignment_students` y su segunda
  ejecución es estable;
- el outbox recupera leases vencidos y persiste notificaciones deduplicadas
  antes del WebSocket;
- el outbox deja de reintentar al intento 10, usa `dead_letter` y limpia solo
  sobres `processed` de más de 90 días; el resumen admin expone aviso/conteo;
- el CORS incluye la cabecera `Idempotency-Key` para el cliente navegador.
- el controlador académico usa validación local estricta; faltantes y campos no
  declarados tienen pruebas negativas;
- transferencias se filtran/paginan por curso/estado en servidor con total real;
- el lifecycle canónico ya expone edición/transiciones/cierres y no borra
  físicamente agregados;
- el batch de pertenencias es atómico y tiene prueba de rollback intermedio;
- la asistencia diaria legacy se acepta como histórico limitado y la nueva
  asistencia por sesión aporta snapshot sin reescribirla;
- el calendario lectivo canónico está separado de `calendar_events` y tiene
  archivo lógico versionado; solo `holiday`/`no_classes` activos con
  `affectsClasses` suprimen ocurrencias;
- la operación de enlace de curso busca coincidencia única exacta en servidor,
  es idempotente y no acepta un UUID público elegido por el cliente;
- la migración 048 protege ese enlace con unicidad y trigger de auditoría y
  quedó aplicada y verificada en producción;
- la activación de curso ya no usa la operación TypeORM inválida detectada en
  la ventana: el QueryBuilder corregido pasó `35/35`, la transacción del fallo
  no dejó estado parcial y la imagen definitiva devolvió `200`;
- el layout administrativo tiene regresión Cypress de escritorio y móvil
  táctil, incluida ausencia de overflow global;
- la conducta de asistencia/pertenencia pasó `12/12` sobre una copia aislada,
  con rollback limpio, y las carreras PostgreSQL de snapshot/pertenencia
  rechazaron la segunda escritura tras esperar lock, dejando una fila;
- el cleanup, el verificador posterior y la eliminación de la copia cerraron a
  cero sin alterar producción ni backup.

## 7. Único pendiente administrativo controlado

No quedó un defecto técnico abierto de la ventana productiva. El único conjunto
de datos pendiente es:

| ID | Pendiente | Tratamiento autorizado | Impacto productivo |
|---|---|---|---|
| R-02 | 18 orígenes legacy admiten más de una pertenencia y permanecen en cuarentena | Resolver caso a caso mediante procedimiento auditado o mantenerlos fuera del roster nuevo; nunca elegir ni cerrar por SQL ad hoc | No afecta a las 103 pertenencias migradas, no deja proyecciones ausentes y no degrada la salud del servicio |

### 7.1 Controles y límites aceptados, no pendientes de despliegue

La siguiente lista delimita la evidencia y fija salvaguardas permanentes. No
describe fallos observados ni tareas bloqueantes de la release cerrada.

| Ámbito | Límite o control aceptado | Regla operativa |
|---|---|---|
| Outbox | Las carreras de snapshot/pertenencia ya tienen evidencia PostgreSQL real; eso no se presenta como *fault injection* entre todos los pasos del procesador. `dead_letter` y el aviso/conteo admin son el control entregado | Mantener los fallos del outbox de 3.6 como hardening; investigar agotados por procedimiento y nunca resetear por SQL ad hoc |
| Bolsa de alumnado | El contrato aceptado valida usuario activo y grants del profesor; no añade otra matrícula temporal implícita | Cualquier cambio de esta regla es una decisión futura de producto, no una corrección de la release |
| Migración 047 | Requiere transacción externa y no crea FK para enlaces de identidad | Reutilizar el wrapper probado con `ON_ERROR_STOP` y monitorizar estados defensivos; la sincronización terminó `8/8`, cero bloqueos |
| Rollback de aplicación | No existe feature flag de runtime | Conservar imágenes anteriores y coordinar sustituciones por rutas/imagen |
| Contratos legacy externos | Este directorio es la referencia vigente de la excepción cross-schema | Cualquier documento anterior se interpreta a la luz de este contrato, sin reactivar escritores legacy |
| Dependencias heredadas | `npm audit --omit=dev` detectó, en los árboles actuales, 52 avisos en MW backend (15 moderados, 37 altos), 9 en MW frontend (6 moderados, 3 altos), 1 alto transitivo en Secretaría backend y 0 en Secretaría frontend; ninguno crítico | Tratarlo como actualización de dependencias separada, con pruebas de regresión. No ejecutar `npm audit fix --force` sobre producción ni mezclar cambios mayores de NestJS, `mjml` o `pptxgenjs` con esta release académica |

La migración 048 y el despliegue están cerrados por evidencia: contrato 048
conforme, enlace exacto e idempotente, backup restaurable, artefactos
desplegados, smokes/E2E verdes y servicios saludables. Cualquier
`410 LEGACY_ACADEMIC_WRITER_RETIRED` identifica un consumidor que debe migrarse,
no una razón para reabrir el escritor antiguo.

## 8. Cierre de la puerta de release

La puerta se cerró satisfactoriamente el **2026-09-01** con:

- suites verdes: MW Panel `240/240` y `1400/1400`, frontend académico `12/12`,
  Secretaría backend `92/92`, frontend `11/11` y corrección focal `35/35`;
- backup de `12.052.505` bytes con SHA-256 verificado y restauración temporal;
- núcleo idempotente, siete métricas a cero, backfill `103/18/0` y 047/048
  conformes;
- sincronización docente `8/8`, enlace exacto/idempotente de 2026-2027 y
  rollover `ready = true`/`safeDraft = true`;
- corrección del `500` sin estado parcial, nueva imagen y activación `200` como
  único curso actual;
- SQL conductual `12/12`, carreras reales con `23514`/`23P01`, cleanup limpio,
  verificador posterior a cero y copia aislada eliminada (`remaining=0`);
- smokes de roles/IDOR y Cypress real `2/2` en escritorio/móvil sin overflow;
- servicios y monitor activos y saludables.

La funcionalidad quedó abierta. Los 18 casos en cuarentena tienen aceptación
administrativa explícita y seguimiento separado; no bloquean la estructura
segura del curso ni convierten el despliegue en parcial.
