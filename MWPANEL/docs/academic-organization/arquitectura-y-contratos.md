# Arquitectura, modelo, servicios, rutas y permisos

## Estado productivo

Esta arquitectura quedó desplegada en producción el **2026-09-01**. El backend
MW Panel definitivo de la ventana es
`mw-panel_backend:academic-org-20260901-1618-02`; los servicios de MW Panel y
Secretaría y su monitor terminaron activos y saludables. Las migraciones del
núcleo y de Secretaría 047/048 están aplicadas y verificadas. El curso
2026-2027 quedó enlazado de forma exacta con Secretaría y activado como único
curso actual después de un rollover con `ready = true` y `safeDraft = true`.
El E2E Cypress real contra `https://plataforma.mundoworld.school` pasó `2/2` en
4 segundos: escritorio `1280×720` y móvil táctil con viewport lógico `390×844`
sin overflow global. Confirmó en la superficie admin 21 asignaciones, 21
grupos, cero pertenencias, cero sesiones y 18 incidencias legacy aisladas.

El primer intento de activación detectó una operación TypeORM inválida y
respondió `500`, pero su transacción se revirtió íntegramente. La corrección usa
QueryBuilder, pasó los `35/35` casos focales del módulo y la activación con la
imagen definitiva respondió `200`; no hubo dos cursos actuales ni estado
parcial que reconciliar.

Las restricciones de asistencia y pertenencia también se ejercitaron sobre la
copia aislada de producción `mw_academic_behavior_20260901_1628`. El SQL
conductual pasó `12/12` con rollback limpio; las carreras PostgreSQL reales de
snapshot y pertenencia esperaron un lock y rechazaron la segunda escritura con
`23514` y `23P01`, respectivamente, dejando una fila en cada agregado. Tras el
cleanup, el verificador devolvió otra vez siete métricas a cero. La copia fue
eliminada (`remaining=0`); esta prueba no escribió en producción ni alteró el
backup.

## 1. Topología encontrada

MW Panel y Secretaría son dos aplicaciones NestJS/React independientes que
comparten la misma base PostgreSQL. El prefijo global de ambas APIs es `/api`.
MW Panel usa por defecto el esquema `public`; Secretaría configura TypeORM con
el esquema `secretaria`, aunque sus integraciones usan SQL cualificado cuando
cruzan el límite.

```text
MW Panel React ──JWT──> MW Panel API ───────────────> public.*
       │                    │                           │
       │                    ├─ outbox ─> WebSocket     │ fuente académica
       │                    │                           │ e identidad canónica
       │                    └─ réplica docente ────────┼────┐
       │                                                │    │
Secretaría React ─JWT─> Secretaría API/proxy ───────────┘    v
                             │                         secretaria.teachers
                             └────────────────────────> secretaria.teacher_replication_audit
```

La organización académica se registra mediante SQL aditivo y se monta en
[AppModule](../../backend/src/app.module.ts) a través de
[AcademicOrganizationModule](../../backend/src/modules/academic-organization/academic-organization.module.ts).
Los servicios usan consultas SQL explícitas y transacciones de TypeORM; las
entidades del módulo describen el esquema, pero no sustituyen al SQL de
migración.

La réplica docente es una integración especial y deliberadamente
cross-schema. Secretaría autentica `secretaria_admin`, reenvía el JWT original
y MW Panel vuelve a exigir `public.users.role = admin`. La mutación se ejecuta
en MW Panel, que es el propietario de la ficha pública.

## 2. Fuente canónica por dato

| Dato | Fuente canónica | Compatibilidad o enlace | Regla de escritura |
|---|---|---|---|
| Identidad y rol | `public.users` | `secretaria.staff_roles` añade permisos propios de Secretaría | El rol público no se cambia durante la réplica docente |
| Nombre/perfil de plataforma | `public.user_profiles` | `secretaria.teachers.full_name` es el nombre operativo local | La réplica solo crea el perfil ausente; no sobrescribe uno existente |
| Ficha docente escolar | `public.teachers` | `secretaria.teachers.mwpanel_teacher_id` | Solo MW Panel crea/selecciona la ficha pública y actualiza el enlace local en la misma transacción |
| Ficha docente de academia | `secretaria.teachers` | `user_id` enlaza a `public.users` | Secretaría mantiene sus campos operativos; no se replican como estructura escolar |
| Curso, asignatura, curso base, aula y franja | `public.academic_years`, `subjects`, `class_groups`, `classrooms`, `time_slots` | Ninguna copia de Secretaría | MW Panel valida existencia, curso y actividad según el recurso |
| Autorización docente | `public.teaching_assignments` y sus tres tablas de alcance | `classGroupId` conserva compatibilidad con alcance simple | Solo Administración la crea |
| Grupo docente escolar | `public.subject_assignments` | `subject_assignment_class_groups` amplía grupos base | Se conserva el ID existente; no se recrea al mover alumnado |
| Pertenencia temporal | `public.subject_group_memberships` | `subject_assignment_students` es la foto del roster actual | La mutación canónica y la proyección se escriben en la misma transacción |
| Pertenencia histórica legacy | `public.student_subject_assignments` como entrada de migración | No debe seguir siendo escritor del nuevo flujo | Se infiere a la tabla temporal mediante dry-run/backfill |
| Horario | `public.schedule_sessions` y `schedule_session_exceptions` | `startTime`/`endTime` son canónicos; `timeSlotId` queda como ancla legacy opcional | Las series se previsualizan y validan por su intervalo real antes de insertar |
| Calendario lectivo | `public.academic_calendar` | `public.calendar_events` sigue siendo calendario comunicativo general | Solo una entrada activa `holiday`/`no_classes` con `affectsClasses = true` cancela docencia; las entradas se versionan y archivan lógicamente |
| Asistencia diaria legacy | `public.attendance_records` | Consumidores diarios existentes | Se conserva sin backfill ni reinterpretación; no es escritora de asistencia por sesión |
| Asistencia por sesión | `public.attendance_session_records` | Se enlaza a alumno, sesión, grupo y curso | Guarda una fila por alumno/ocurrencia y snapshot inmutable de hora, aula y zona efectiva; las correcciones cambian estado/detalle/version, no el contexto histórico |
| Auditoría académica | `public.academic_audit_logs` + `academic_audit_contexts` | Contexto organizativo enlazado 1:1 | Append-only dentro de la misma transacción de negocio |
| Aviso académico | `public.academic_outbox_events` + `public.notifications` | Evento WebSocket `academic_updated` | El outbox nace con la mutación; después del commit crea una notificación idempotente y emite la invalidación; tras 10 intentos pasa a `dead_letter` |
| Auditoría de réplica docente | `secretaria.teacher_replication_audit` | `correlation_id` permite repetición segura | Append-only; `NOTIFY` solo tras un insert exitoso confirmado |
| Grupos de academia | `secretaria.groups` | Ninguno | Permanecen fuera de la organización escolar de MW Panel |

No debe inferirse que todo `public.*` pertenece exclusivamente al proceso de MW
Panel: la base es compartida y existen integraciones revisadas. La regla útil es
la **propiedad por agregado**: Secretaría puede consumir identidad y estructura
pública; la organización escolar se muta por los servicios de MW Panel. La
réplica docente es la excepción cross-schema explícita y auditada.

Las rutas legacy del controlador de asignaturas que creaban/editaban/borraban
asignaciones o reemplazaban directamente su alumnado quedaron retiradas con
`410 LEGACY_ACADEMIC_WRITER_RETIRED` y una ruta canónica. La vigilancia
postdespliegue debe tratar cualquier consumidor que aún reciba ese `410` como
una integración antigua que debe migrarse; no se reactiva el escritor directo
de roster, horario o grupo.

## 3. Entidades y relaciones

```text
academic_years ─┬─< teaching_assignments >─ teachers ── users ── user_profiles
                │          │
                │          ├─< teaching_assignment_class_groups >─ class_groups
                │          ├─< teaching_assignment_time_slots >──── time_slots
                │          └─< teaching_assignment_classrooms >──── classrooms
                │
                └─< subject_assignments (grupo estable)
                           │       │
                           │       ├─< subject_group_teachers >─ teachers
                           │       ├─< subject_group_memberships >─ students
                           │       └─< schedule_sessions
                           │              ├─< schedule_session_exceptions
                           │              └─< attendance_session_records >─ students
                           │
                           ├─< academic_transfer_requests
                           └─< academic_conflict_exceptions

academic_audit_logs ─1─ academic_audit_contexts
academic_command_idempotency       academic_outbox_events ─< notifications
academic_years ─< academic_calendar       attendance_records (legacy separado)
                                                 sourceEventId + userId (UNIQUE)

secretaria.teachers ──user_id────────────> public.users
                    └─mwpanel_teacher_id─> public.teachers
                    └─< teacher_replication_audit
```

### 3.1 Autorización y grupo

`teaching_assignments` no es una clase ni un grupo: autoriza a un profesor, una
asignatura, una vigencia y tres capacidades (`canCreateGroups`,
`canManageMemberships`, `canManageSchedule`). Las tablas puente limitan grupos
base, franjas y aulas; una lista vacía de franjas o aulas significa “sin
restricción” al crear sesiones. Una lista vacía de grupos base no permite que
un profesor añada grupos base al crear su grupo.

`subject_assignments` sigue siendo el grupo/asignatura consumido por módulos
preexistentes. La migración añade `teachingAssignmentId`, estado organizativo,
vigencia, versión y fecha de archivo, sin cambiar IDs anteriores. Un grupo
creado desde autorización activa nace `active`; desde autorización en borrador
nace `draft`.

### 3.2 Pertenencia temporal

Cada fila de `subject_group_memberships` contiene intervalo efectivo, estado,
motivo, procedencia, actor, versión y, si procede, origen/destino/transferencia.
El intervalo usa semántica `[effectiveFrom, effectiveTo)`: la fecha de salida no
pertenece al grupo antiguo y puede ser la fecha de entrada al nuevo. La
restricción GiST evita solapamientos históricos del mismo alumno dentro del
mismo grupo.

La tabla `subject_assignment_students` no guarda historia. Es una proyección
para consumidores que solo necesitan el roster vigente. Nunca debe usarse para
reconstruir cuándo o por qué cambió una pertenencia.

El backfill productivo dejó 103 pertenencias inferidas con proyección completa
y 18 fuentes legacy ambiguas en
`academic_membership_migration_issues`. Estas últimas no forman parte de la
fuente canónica hasta que Administración adopte una decisión auditada; la
cuarentena es deliberada y no representa una inconsistencia técnica del roster
migrado.

### 3.3 Horario y excepciones

Una fila de `schedule_sessions` representa una serie, no todas sus ocurrencias.
Guarda vigencia, día, intervalo canónico `startTime`/`endTime`, aula,
recurrencia, ancla legacy opcional, paridad, zona horaria, estado y versión.
La franja no determina la duración: una sesión puede ocupar 40, 45, 60 minutos
o cualquier intervalo al minuto entre 15 minutos y 12 horas. Cuando una
asignación limita franjas, la unión continua de sus franjas activas debe cubrir
el intervalo completo; omitir `timeSlotId` no elude esa autorización. Las
cancelaciones, reprogramaciones, cambios de aula y sustituciones se añaden en
`schedule_session_exceptions`; no se reescribe la serie original.

`academic_conflict_exceptions` autoriza, con motivo y vigencia, un solapamiento
concreto de alumno, profesor o aula. No es una desactivación global del motor.

La asistencia identifica una ocurrencia por sesión+fecha. El índice
`uq_schedule_session_added_occurrence_active` impide que dos excepciones
activas `one_off`/`reschedule` desemboquen en la misma fecha para una sesión;
si existiera una duplicidad legacy, el resolvedor no colapsa filas y exige
revisión administrativa.

`academic_calendar` es la única fuente de verdad para días lectivos del motor.
Una entrada activa de tipo `holiday` o `no_classes` con
`affectsClasses = true` elimina las ocurrencias de esa fecha. Otros tipos no
suprimen docencia aunque lleven esa marca; `calendar_events` puede anunciar el
mismo día, pero no decide si hay clase. El contrato canónico conserva entradas
archivadas con `isActive = false`, `archivedAt` y versión; no usa `DELETE`
físico.

### 3.4 Asistencia coexistente

La asistencia diaria preexistente (`attendance_records`) permanece intacta y
continúa atendiendo sus consumidores legacy. No se copia automáticamente a la
nueva tabla ni se deduce una sesión histórica que el dato original no guardó.

`attendance_session_records` añade granularidad por ocurrencia. Su clave de
negocio es alumno + sesión + fecha. Además de grupo y curso, congela
`occurrenceStartTime`, `occurrenceEndTime`, `occurrenceClassroomId`,
`occurrenceTimezone` y `responsibleTeacherIds`. Un trigger impide cambiar
alumno, sesión, grupo, curso, fecha o snapshot después del alta. Una corrección
sí puede modificar estado, justificación, llegada/salida y versión, siempre
con auditoría. El SQL aborta si encuentra filas antiguas de esta tabla sin
snapshot: no reconstruye el pasado usando el horario actual.

La ejecución conductual aislada confirmó en PostgreSQL real el alta y la
corrección permitidas, la inmutabilidad del snapshot, la pertenencia efectiva,
el contexto común de una ocurrencia, los límites del curso, la existencia de
docentes, la FK compuesta sesión/grupo, la exclusión temporal y el `RESTRICT`
del docente referenciado.

### 3.5 Libro de auditoría y outbox

Los cambios de organización se anexan a la cadena hash ya existente
`academic_audit_logs`. `academic_audit_contexts` añade rol, fecha efectiva,
correlación, resultado, origen y referencias de alumno/grupo. Ambas tablas
tienen protección append-only. Un advisory lock común serializa a todos los
escritores del libro.

El outbox guarda el aviso en la misma transacción. Un proceso cada tres segundos
reclama hasta 50 eventos con `FOR UPDATE SKIP LOCKED`, concede un lease de cinco
minutos y recupera cualquier `processing` vencido. Tras el commit crea en
`notifications` una fila por destinatario, deduplicada por
`(sourceEventId, userId)`, y después emite `academic_updated` solo a los usuarios
afectados. El payload no contiene nombres, notas ni observaciones. Un fallo se
reprograma a `15 segundos × número de intento`, con tope teórico de una hora;
con el límite actual de 10 intentos la espera máxima efectiva es 150 segundos.
Al alcanzar el intento 10 queda en `dead_letter`. Cada hora se eliminan, en
lotes de hasta 1.000, idempotencias
completadas vencidas y sobres `processed` con más de 90 días. No se eliminan
auditoría, notificaciones persistentes ni eventos `dead_letter`.

## 4. Servicios y responsabilidades

| Servicio | Responsabilidad comprobada |
|---|---|
| `AcademicOrganizationService` | Resumen y lecturas con alcance; crear autorización y grupo; bolsa de alumnado; cálculo de permisos |
| `AcademicLifecycleService` | Editar y transicionar autorizaciones/grupos; cerrar membresías; asignar, editar y finalizar docencia adicional; consulta admin paginada de auditoría |
| `AcademicBulkMembershipService` | Preview de 1–100 alumnos y confirmación atómica del lote; bloquea todo el lote si un caso requiere aprobación o no es accionable |
| `AcademicTransferService` | Previsualizar alta/transferencia; crear solicitud; aplicar, aprobar o rechazar; mantener roster compatible |
| `AcademicScheduleQueryService` | Construir patrones efectivos con ventanas de docentes/alumnos y excepciones; cargar autorizaciones de conflicto |
| `AcademicConflictEngineService` | Expandir ocurrencias y detectar coincidencia temporal por alumno, profesor o aula |
| `AcademicSessionCommandService` | Previsualizar/crear sesiones; registrar excepciones de sesión y autorizaciones de solapamiento |
| `AcademicSessionLifecycleService` | Editar/mover series y previsualizar/confirmar su archivo lógico con versión, locks e impacto |
| `AcademicSessionAttendanceService` | Resolver roster histórico de una ocurrencia y registrar/corregir un lote de asistencia con versiones, auditoría y outbox |
| `AcademicCalendarService` | Listar el calendario lectivo y crear/editar/archivar entradas versionadas; solo Administración escribe |
| `AcademicCommandSupportService` | Hash estable, idempotencia, locks ordenados, auditoría encadenada y outbox |
| `AcademicOutboxProcessor` | Reclamar/recuperar eventos, persistir notificaciones idempotentes y emitir el WebSocket posterior al commit |
| `SecretariaTeacherReplicationService` (MW Panel) | Clasificar, bloquear identidad, crear perfil/ficha pública si falta, enlazar Secretaría y auditar por docente |
| `TeacherReplicationProxyService` (Secretaría) | Reenviar JWT y contrato al backend MW Panel con timeout y errores seguros |
| `AcademicYearLinkService` (Secretaría) | Enlazar un curso local con la única coincidencia pública exacta de nombre/fechas, bajo transacción y locks; nunca acepta el UUID público desde cliente |

## 5. Contrato REST de organización académica

Todas las rutas usan JWT y viven bajo `/api/academic-organization`. `A` =
admin, `P` = profesor, `E` = estudiante, `F` = familia.

| Método y ruta | Roles | Control adicional | Resultado principal |
|---|---|---|---|
| `GET /summary?academicYearId&studentId?` | A/P/E/F | Familia: alumno legalmente vinculado; E se resuelve a sí mismo; solo A recibe salud operativa del outbox | Contadores, avisos legacy/migración y, para A, `deadLetterEvents`/`ACADEMIC_OUTBOX_DEAD_LETTER` |
| `GET /teaching-assignments?academicYearId&limit?&offset?` | A/P | P solo sus autorizaciones; total real | Autorizaciones y alcances paginados |
| `POST /teaching-assignments` | A | `Idempotency-Key`, motivo, referencias y vigencia | Autorización nueva |
| `PATCH /teaching-assignments/:id` | A | `expectedVersion`, motivo, `Idempotency-Key`; valida uso de alcances | Autorización editada |
| `POST /teaching-assignments/:id/activate` | A | Versión, motivo e idempotencia | Activa borrador/suspendida |
| `POST /teaching-assignments/:id/suspend` | A | Rechaza grupos o sesiones dependientes activos | Suspensión versionada |
| `POST /teaching-assignments/:id/archive` | A | Solo desde `draft`/`suspended`/`ended`; exige grupos archivados y ninguna dependencia activa | Archivo lógico; una `active` se suspende antes; nunca borrado físico |
| `GET /groups?academicYearId&status?&studentId?&limit?&offset?` | A/P/E/F | Alcance por rol; familia vinculada | Grupos visibles |
| `POST /groups` | A/P | P debe ser titular, autorización activa y `canCreateGroups`; `Idempotency-Key` | Grupo docente |
| `PATCH /groups/:id` | A/P | Versión, motivo e idempotencia; P titular, con autorización propia activa, `canCreateGroups` y sin retroactividad | Nombre, horas, grupos base o vigencia editados |
| `POST /groups/:id/activate` | A/P | Solo `draft`/`legacy`; P revalida autorización propia activa, `canCreateGroups` y no retroactividad | Grupo activo |
| `POST /groups/:id/finalize` | A | Sin membresías, sesiones ni docentes adicionales activos | Grupo finalizado |
| `POST /groups/:id/archive` | A | Solo desde `finalized` y sin actividad | Archivo lógico |
| `GET /groups/:id/context?studentId?` | A/P/E/F | Alcance por grupo; roster completo solo A/P | Grupo, docentes, sesiones y pertenencias autorizadas |
| `GET /groups/:id/student-pool?query?&educationalLevelId?&cycleId?&courseId?&classGroupId?&limit?&offset?` | A/P | `canManageMemberships`; P limitado por `teacher_student_access`; total real | Candidatos filtrados y conflictos |
| `POST /groups/:id/memberships/preview` | A/P | Permiso de destino; P no retroactivo | Hash, versiones, conflicto y aprobación requerida |
| `POST /groups/:id/memberships/confirm` | A/P | `Idempotency-Key`, hash y versión; permiso revalidado | Cancelación, cambio directo o solicitud pendiente |
| `POST /groups/:id/memberships/batch-preview` | A/P | 1–100 alumnos, fecha y mismos permisos individuales | Impacto agregado, detalle y hash del lote |
| `POST /groups/:id/memberships/batch-confirm` | A/P | Hash, versión destino, motivo e idempotencia; todo o nada | Lote completado o rollback total |
| `POST /groups/:groupId/memberships/:membershipId/close` | A/P | Versión, fecha efectiva, motivo e idempotencia; P no retroactivo | Pertenencia cerrada y proyección actualizada |
| `POST /groups/:id/teachers` | A | Rol `co_teacher`/`substitute`/`support`, vigencia, versión e idempotencia | Docencia adicional asignada |
| `PATCH /groups/:id/teachers/:teacherLinkId` | A | Versión de grupo, motivo e idempotencia | Rol/vigencia adicional editados |
| `POST /groups/:id/teachers/:teacherLinkId/end` | A | Fecha final no futura, versión, motivo e idempotencia | Docencia adicional terminada/revocada |
| `GET /sessions?academicYearId&subjectAssignmentId?&studentId?` | A/P/E/F | Alcance por rol/familia | Series visibles |
| `POST /sessions/impact` | A/P | A o titular con `canManageSchedule` | Impacto y `previewHash` |
| `POST /sessions` | A/P | Mismo permiso, `expectedGroupVersion`, `previewHash` obligatorio e `Idempotency-Key`; P no retroactivo | Serie nueva |
| `PATCH /sessions/:id` | A/P | Preview vigente, versión, motivo, idempotencia y permiso en origen/destino | Serie editada o movida |
| `POST /sessions/:id/archive-impact` | A/P | Fecha efectiva y permiso | Ocurrencias/recursos afectados, avisos y hash |
| `POST /sessions/:id/archive` | A/P | Versión, hash, fecha, motivo e idempotencia; P no retroactivo | Archivo lógico de serie |
| `POST /sessions/:id/exceptions` | A | `Idempotency-Key` y motivo | Excepción de ocurrencia |
| `POST /conflict-exceptions` | A | `Idempotency-Key`, recurso, vigencia y motivo | Solapamiento autorizado |
| `GET /sessions/:id/attendance?occurrenceDate&studentId?` | A/P/E/F | Ocurrencia real; E/F solo alumno propio/vinculado y perteneciente en la fecha | Roster/registro histórico autorizado |
| `POST /sessions/:id/attendance` | A/P | 1–100 filas, `expectedSessionVersion`, `expectedGroupVersion`, versión por fila corregida, motivo e idempotencia; P solo sesión efectiva del curso actual | Lote transaccional de asistencia por sesión |
| `GET /calendar?academicYearId` | A/P | Calendario administrativo/lectivo del curso | Entradas activas y archivadas, total real |
| `POST /calendar` | A | Fecha dentro del curso, motivo e idempotencia | Entrada lectiva activa |
| `PATCH /calendar/:id` | A | `expectedVersion`, motivo e idempotencia | Entrada lectiva editada |
| `POST /calendar/:id/archive` | A | `expectedVersion`, motivo e idempotencia | Archivo lógico idempotente |
| `GET /transfer-requests?academicYearId&status?&limit?&offset?` | A/P | Curso obligatorio; P solo solicitudes propias o de destinos donde enseña | Solicitudes paginadas y total real |
| `POST /transfer-requests/:id/approve` | A | Versión, motivo e `Idempotency-Key` | Transferencia o estado `stale` |
| `POST /transfer-requests/:id/reject` | A | Versión, motivo e `Idempotency-Key` | Rechazo auditado |
| `GET /audit?...&limit?&offset?` | A | Filtros por curso, entidad, acción, actor, grupo, alumno, correlación, resultado y fechas | Auditoría académica paginada y total real |

Salvo la decisión `cancel`, toda mutación exige un motivo de 10 a 1000
caracteres. Las fechas de negocio usan `YYYY-MM-DD`; las horas de entrada usan
`HH:mm` (se normalizan a `time` en PostgreSQL) y el horario usa por defecto
`Europe/Madrid`.

`batch-confirm` nunca aplica parcialmente: si un alumno necesita aprobación,
ya pertenece al destino, cambia desde el preview o falla al escribir, se
revierte el lote completo. En transferencias retroactivas administrativas se
recortan o rechazan intervalos históricos solapados antes del alta destino,
conservando el tramo anterior y la trazabilidad en vez de depender de un fallo
de la restricción GiST.

En las colecciones actuales, cada grupo incluye `teachingAssignmentId`,
`capabilities` y `permissions`; cada sesión incluye además los campos planos
`groupName`, `subjectName`, `startTime`, `endTime` y `classroomName`. El cliente
mantiene *fallbacks* de compatibilidad, pero estos nombres planos forman el
contrato comprobado de la integración.

## 6. Contrato REST de réplica docente

La entrada pública para Secretaría es
`/api/secretaria/teacher-replication`; el proxy llama a
`/api/admin/secretaria-teacher-replication` en MW Panel.

| Método/sufijo | Cuerpo | Respuesta |
|---|---|---|
| `GET status?includeInactive=false` | Sin cuerpo | IDs locales/públicos, estado, accionabilidad, perfil ausente y mensaje seguro |
| `POST preview` | `teacherIds` únicos de 1 a 100; `correlationId` opcional | Conteos y estados; no escribe |
| `POST reconcile` | Lo anterior + `mode` (`manual`, `automatic`, `backfill`) y `dryRun` opcional | Resultado atómico por docente y totales del lote |

Se requieren simultáneamente `secretaria_admin` en Secretaría y `admin` en
`public.users`. `direccion`, `secretaria_staff` o `secretaria_teacher` no
bastan. Los estados son `linked`, `ready`, `no_account`, `inactive_local`,
`identity_missing`, `user_inactive`, `role_mismatch` y `link_conflict`.

La respuesta de estado evita nombres y correos. Un caso solo es accionable si
la ficha local está activa, tiene `user_id`, la identidad pública existe y está
activa con rol `teacher`, y los enlaces no son incompatibles.

### 6.1 Enlace de curso de Secretaría (migración 048)

`secretaria.academic_years.mwpanel_academic_year_id` es un enlace, no una
segunda definición del curso público. La operación administrativa solo debe
asignarlo tras coincidencia exacta de nombre y fechas. La migración 048:

- aborta si un mismo curso público ya aparece enlazado más de una vez;
- crea el índice único parcial
  `uq_secretaria_academic_years_mwpanel` para enlaces no nulos;
- instala, si falta, `trg_audit_academic_years` sobre INSERT/UPDATE/DELETE,
  reutilizando `secretaria.fn_audit()` y el historial administrativo existente;
- aborta si la función canónica de auditoría no existe.

El fichero incluye su propia transacción. En la ventana productiva del
2026-09-01 se aplicó y verificó su contrato: índice único parcial y trigger
conformes. El curso 2026-2027 se enlazó después mediante coincidencia exacta y
la repetición devolvió `already_linked`, sin una segunda escritura.
Como el SQL no reemplaza un trigger homónimo, el preflight debe comprobar que
el existente, si lo hay, está habilitado, cubre INSERT/UPDATE/DELETE por fila y
ejecuta `secretaria.fn_audit()`.

La operación entregada es
`POST /api/secretaria/catalog/years/:secretariaYearId/link-mwpanel`, sin ID de
MW Panel en el cuerpo. Exige `secretaria_admin` y UUID v4; el servidor bloquea
el curso local y las coincidencias públicas, exige exactamente un nombre y
fechas iguales, impide reutilizar el curso público y devuelve `linked` o
`already_linked`. La repetición exacta no vuelve a escribir.

## 7. Matriz efectiva de permisos

| Capacidad | Admin MW | Profesor MW | Estudiante MW | Familia MW | Admin Secretaría + Admin MW |
|---|---:|---:|---:|---:|---:|
| Ver resumen/grupos/sesiones | Todo el curso | Grupos propios o docencia activa | Sus pertenencias activas o cerradas | Solo alumno seleccionado y vinculado | No aplica |
| Ver roster completo | Sí | Sí, en grupos visibles | No; solo su fila | No; solo fila del alumno seleccionado | No aplica |
| Crear autorización docente | Sí | No | No | No | No aplica |
| Crear grupo | Sí | Solo titular con capacidad y sin retroactividad | No | No | No aplica |
| Gestionar bolsa/pertenencias | Sí | Solo titular con capacidad; bolsa limitada por grant | No | No | No aplica |
| Transferir entre todos los grupos implicados | Sí | Directo solo si controla también todos los orígenes; si no, solicita aprobación | No | No | No aplica |
| Crear sesión | Sí | Solo titular con capacidad y sin retroactividad | No | No | No aplica |
| Crear excepción horaria/solapamiento | Sí | No | No | No | No aplica |
| Aprobar/rechazar transferencia | Sí | No | No | No | No aplica |
| Listar auditoría académica | Sí, por `GET /api/academic-organization/audit` | No | No | No | No aplica |
| Verificar integridad de la cadena | Sí, por `GET /api/evaluations/audit-log/verify` | No | No | No | No aplica |
| Previsualizar/ejecutar réplica docente | No desde el módulo académico | No | No | No | Sí; debe cumplir ambos roles |

Un profesor añadido como co-docente o apoyo mediante
`subject_group_teachers` obtiene lectura del grupo, pero las capacidades de
mutación actuales se comprueban contra el titular de `teaching_assignments`.

## 8. Superficie frontend

- Administración: `/admin/academic-organization`; el alias anterior
  `/admin/organizacion-asignaturas` redirige a esa ruta.
- Profesorado: `/teacher/groups` monta la misma pantalla con acciones filtradas
  por capacidades.
- Estudiantes y familias no montan esta pantalla. Sus horarios existentes se
  invalidan al recibir `academic_updated` y se recargan desde sus endpoints
  específicos.
- Secretaría muestra la réplica en “Profesores” solo a `secretaria_admin` y
  también la intenta automáticamente al crear o completar una cuenta docente.

Las rutas del controlador permiten lecturas E/F para consumidores futuros,
pero el cliente `academicOrganizationService` actual no añade `studentId` en
sus métodos de resumen/grupos/sesiones. No debe interpretarse la autorización
backend como una pantalla E/F ya entregada.
