# Flujos, conflictos, concurrencia e historial

## Estado productivo

Los flujos descritos están activos en producción desde el **2026-09-01**. El
rollover dejó 2026-2027 como único curso actual con estructura de borrador
segura; los smokes por rol e IDOR devolvieron los resultados esperados y los
servicios/monitor quedaron saludables. El E2E Cypress productivo pasó `2/2` en
4 segundos, con escritorio y viewport móvil táctil `390×844` sin overflow
global; sus capturas
confirmaron 2026-2027 actual, 21 asignaciones, 21 grupos, cero pertenencias y
cero sesiones. El backfill incorporó 103 pertenencias
inferidas sin proyecciones ausentes. Otros 18 orígenes legacy permanecen
aislados en cuarentena porque admitían más de una interpretación: su resolución
es una tarea administrativa auditada, no un fallo transaccional ni una
pertenencia incompleta dentro del conjunto migrado.

## 1. Flujo administrativo de extremo a extremo

1. Administración crea una **asignación docente** dentro de un curso académico:
   profesor, asignatura, alcance permitido, vigencia, capacidades y motivo.
2. Administración o el profesor autorizado crea un **grupo docente**. El ID de
   `subject_assignments` resultante será estable para horario, cuaderno,
   calificaciones y expediente.
3. Se consulta la **bolsa de alumnado**. El sistema limita la bolsa del profesor
   con `teacher_student_access` y calcula conflictos por candidato.
4. La incorporación se **previsualiza**. La respuesta incluye versión del grupo,
   `previewHash`, grupos de origen incompatibles, alcance y necesidad de
   aprobación.
5. Al confirmar, el backend bloquea el contexto académico del alumno, repite la
   previsualización y compara hash/versión. Si el profesor controla todos los
   grupos implicados, aplica el cambio; en otro caso crea una solicitud para
   Administración.
6. El horario también sigue **impacto → revisión → confirmación**. Una sesión
   con conflicto no autorizado se rechaza.
7. En la misma transacción de cada cambio se actualizan versión/proyección, se
   anexa auditoría y se encola el evento. El WebSocket solo invalida vistas
   después del commit.

El controlador canónico ya expone edición y ciclo de vida de autorizaciones,
grupos y sesiones, cierre de membresías y vigencia de docencia adicional. No
hay borrado físico. Las transiciones inválidas se rechazan con conflicto. Las
ediciones, transiciones y confirmaciones exigen versión; toda escritura exige
motivo e idempotencia, con los hashes de preview donde el contrato los define.

## 2. Flujos por rol

### Administración de MW Panel

- Ve todo el curso y los avisos de grupos legacy/incidencias de migración.
- Es el único rol que crea autorizaciones, permite retroactividad, registra
  excepciones horarias o de conflicto y resuelve solicitudes de transferencia.
- Puede crear grupos y sesiones incluso sobre agregados legacy; el comentario
  de compatibilidad del servicio permite recursos sin `teachingAssignmentId`
  solo porque Administración llega a ese punto.
- Debe revisar el impacto y el motivo; que una ruta sea administrativa no
  elimina controles de versión, conflicto o idempotencia.

### Profesorado de MW Panel

- Ve autorizaciones propias y grupos donde es titular legacy o docente activo.
- Crear grupo exige ser el profesor de la autorización, estado `active`,
  `canCreateGroups = true`, vigencia autorizada y fecha no retroactiva.
- Gestionar alumnado exige ser titular de una autorización activa con
  `canManageMemberships = true`; la bolsa añade un grant vigente de
  `teacher_student_access` por alumno/curso.
- Crear sesión exige ser titular de una autorización activa con
  `canManageSchedule = true`, recursos permitidos y fecha no retroactiva.
- Si un conflicto de alumno afecta a un grupo origen que no controla, no mueve
  al alumno: crea una solicitud pendiente.
- Ser co-docente, sustituto o apoyo da lectura, no las capacidades de mutación
  del titular en la implementación actual.

### Estudiante

- El backend resuelve `public.students.id` a partir del usuario autenticado.
- Solo devuelve grupos y sesiones asociados a sus pertenencias temporales
  `active` o `ended` del curso pedido.
- La ficha contextual limita las pertenencias a su propia fila y nunca expone
  el roster.
- No hay rutas de escritura ni pantalla de organización para este rol.

### Familia

- Debe seleccionar expresamente un alumno cuando usa estas rutas.
- `FamilyAccessService` comprueba la relación de tutela; la comprobación se
  repite al resolver el alcance.
- Solo recibe grupos/sesiones del alumno y su fila de pertenencia. No ve el
  roster de otros alumnos.
- No hay rutas de escritura ni pantalla de organización para este rol.

### Administración de Secretaría

- En “Profesores” consulta el estado de réplica y previsualiza uno o hasta 100
  docentes.
- Secretaría autentica primero `secretaria_admin`. MW Panel autentica de nuevo
  el mismo JWT y exige rol público `admin`.
- Cada docente se procesa en una transacción independiente: un caso bloqueado
  no revierte los casos seguros del lote.
- La réplica automática tras crear/editar una cuenta es de mejor esfuerzo: el
  alta local sigue válida si MW Panel no está disponible y el caso queda para
  revisión manual.

## 3. Alta y transferencia de alumnado

### 3.1 Previsualización

El servicio valida permiso de destino, mutabilidad del grupo, alumno activo y,
para profesor, grant en el curso. Después simula al alumno en cada patrón del
grupo destino desde `effectiveFrom` y busca conflictos con el resto de sesiones.

El hash SHA-256 se calcula sobre datos ordenados y relevantes: destino, versión,
alumno, fecha, pertenencia actual y conflictos con sus recursos/fechas. La
respuesta humana (`displayName`, etiquetas) no forma parte de la decisión
criptográfica.

`sourceGroupIds` contiene los grupos que causan conflictos **bloqueantes**. No
significa “todos los grupos actuales del alumno”: pertenecer a varias
asignaturas compatibles es posible.

### 3.2 Confirmación y aprobación

- `decision = cancel` no escribe nada.
- Una confirmación vuelve a calcular todo dentro de la transacción.
- Hash distinto produce `STALE_TRANSFER_PREVIEW`; versión distinta indica
  edición concurrente. En ambos casos hay que recargar y revisar.
- Si el profesor no controla todos los orígenes, se inserta una única solicitud
  pendiente por alumno, destino y fecha. Repetir el escenario reutiliza la
  solicitud existente.
- Al aprobar, Administración bloquea solicitud y contexto, comprueba versión y
  previsualiza de nuevo. Si el impacto ya no coincide, marca la solicitud
  `stale`, audita el rechazo y encola aviso al solicitante; no transfiere.
- Al aplicar, una pertenencia de origen con fecha anterior se cierra en
  `effectiveFrom`; si había empezado ese mismo día se marca `rejected`. Se crea
  la pertenencia destino y se actualiza la proyección vigente.

Para una corrección retroactiva administrativa, el servicio también detecta
intervalos `ended` de origen o destino que solapen la nueva fecha. Conserva el
tramo previo recortando `effectiveTo`; si el intervalo empieza en o después de
la fecha corregida, lo marca `rejected`. Así la nueva pertenencia no choca con
la exclusión GiST y el pasado anterior a la corrección permanece trazable.

Todas las filas implicadas llevan el mismo `transferId`; la auditoría guarda la
lista de orígenes y el destino. El cierre y el alta son atómicos.

### 3.3 Incorporación por lote

El preview batch acepta entre 1 y 100 IDs únicos y calcula cada caso con el
mismo motor individual. Devuelve `requested`, `actionable`,
`requiringApproval`, `alreadyMembers`, detalle por alumno y un único hash.

La confirmación ordena y bloquea grupos/alumnos, bloquea filas, repite todo el
preview y compara hash y versión del destino. El lote completo se rechaza si
un solo alumno requiere aprobación, ya pertenece al destino o dejó de ser
accionable. Todas las escrituras se ejecutan en una transacción; un fallo en el
alumno N revierte los N−1 anteriores, auditoría, outbox y proyección incluidos.

## 4. Ciclos de vida canónicos

- Una autorización puede activarse desde `draft`/`suspended`. Suspender exige
  estado `active` y ausencia de grupos/sesiones dependientes activos. Archivar
  solo admite origen `draft`, `suspended` o `ended` y exige que todos los
  grupos vinculados estén archivados; por tanto una autorización `active` se
  suspende antes de archivarse.
- Un grupo se activa desde `draft`/`legacy`. Finalizar exige cerrar antes
  membresías, sesiones y docentes adicionales activos. Solo un grupo
  `finalized` puede archivarse.
- La serie horaria se edita o mueve con preview final dentro de transacción y
  permisos tanto en origen como destino. El archivo usa
  `archive-impact → archive`, versión, hash e impacto de ocurrencias/recursos.
- Una membresía activa puede cerrarse con fecha efectiva y versión. El
  profesorado no puede hacerlo retroactivamente.
- Co-docencia, sustitución y apoyo tienen vínculo propio, vigencia y estado; se
  asignan/editan/finalizan sin sustituir el `teacherId` principal legacy.

Todos estos cierres son lógicos. Ningún endpoint canónico elimina físicamente
autorizaciones, grupos, sesiones, membresías o vínculos docentes.

### 4.1 Rollover productivo 2026-2027

El rollover productivo clonó 6 grupos base, 21 `subject_assignments`, 21
`teaching_assignments` y 4 periodos de evaluación. La postcondición registró
cero alumnos, pertenencias, sesiones, grupos inseguros, autorizaciones con
capacidades habilitadas o asignaciones sin autorización. La lectura posterior
devolvió `ready = true` y `safeDraft = true`.

El primer intento de activar el curso respondió `500` por una llamada TypeORM
inválida. La transacción se revirtió íntegramente, por lo que el curso anterior
siguió siendo el único actual. Tras sustituir esa operación por QueryBuilder,
pasar la suite focal `35/35` y desplegar la imagen
`mw-panel_backend:academic-org-20260901-1618-02`, la activación respondió `200`
y 2026-2027 quedó como único curso actual. Las autorizaciones y grupos clonados
siguen en borrador seguro hasta revisión administrativa; activar el curso no
habilita por sí solo sus capacidades.

## 5. Recurrencias

| Tipo | Regla efectiva encontrada |
|---|---|
| `weekly` | Ocurre cada semana en `dayOfWeek` dentro de la vigencia |
| `alternating` | Requiere `weekParity`; A usa desplazamientos pares y B impares respecto de `recurrenceAnchorDate` |
| `fortnightly` | El motor actual aplica la misma alternancia de dos semanas y también exige `weekParity` |
| `one_off` | Solo ocurre en `occurrenceDate`, que debe quedar dentro de la vigencia; `dayOfWeek` no decide la ocurrencia |

El ancla representa el inicio de una semana A común del centro. Las fechas se
comparan como fecha civil UTC para evitar desplazamientos al expandir días; las
restricciones retroactivas usan la fecha civil de `Europe/Madrid`.

El motor admite como máximo 800 días en la ventana escaneada de un par de
patrones. La regresión de release debe conservar la prueba de un límite de
curso real y el error esperado para periodos mayores.

La corrección coordinada ya está incorporada: el formulario solicita
`weekParity` tanto para `alternating` como para `fortnightly`, mientras mantiene
`recurrenceAnchorDate` como fecha inicial de referencia. La aceptación debe
incluir una prueba A/B de ambos tipos para evitar que una regresión del cliente
vuelva a enviar una recurrencia incompleta.

## 6. Excepciones de sesión

Las excepciones son registros aditivos:

- `cancellation`: elimina la ocurrencia original de esa fecha.
- `reschedule`: cancela la fecha original y crea una ocurrencia en
  `replacementDate`, con franja/aula/profesor opcionales.
- `one_off`: añade una ocurrencia alternativa con fecha obligatoria.
- `room_override`: conserva fecha y horario, cambia aula.
- `teacher_substitution`: conserva fecha y horario, cambia profesor.

Salvo cancelación, el patrón efectivo se vuelve a contrastar contra todas las
sesiones. Solo Administración dispone de esta ruta y no hay interfaz en la
pantalla actual; debe operarse mediante una herramienta administrativa
revisada, nunca con SQL ad hoc.

Una sustitución solo admite un profesor público activo que tenga vínculo
`primary`, `co_teacher`, `substitute` o `support` activo y vigente en la fecha
efectiva. Aula y franja alternativas deben estar activas y, si la autorización
definió alcance, dentro de ella. Estos controles se repiten bajo lock antes de
insertar la excepción.

Dos `one_off`/`reschedule` activos de la misma sesión no pueden compartir
`replacementDate`: lo impide un índice único. El resolvedor conserva además la
defensa para datos legacy y rechaza una fecha con más de una ocurrencia, sin
escoger ni fusionar arbitrariamente.

## 7. Detección y autorización de conflictos

Para cada par de series del mismo curso, el motor:

1. Expande las fechas efectivas, cancelaciones y overrides.
2. Descarta intervalos contiguos: hay solapamiento solo si
   `inicioA < finB && inicioB < finA`.
3. Resuelve docentes y alumnos vigentes en esa fecha mediante ventanas
   `[desde, hasta)`.
4. Genera un conflicto por recurso común: `student`, `teacher` o `classroom`.
5. Busca una autorización aprobada, para ese recurso, grupos y fecha. Acepta la
   dirección directa o inversa cuando se especificaron ambos grupos.
6. Marca como bloqueante lo que no tenga autorización.

Una autorización de conflicto no borra el conflicto: lo mantiene visible con
`authorized = true` y su `exceptionId`. Así se conserva la explicación de por
qué una coincidencia fue aceptada.

## 8. Concurrencia

### 8.1 Locks cooperativos

`AcademicCommandSupportService` toma advisory locks transaccionales con prefijo
`academic:`. Los recursos se deduplican y ordenan antes de bloquearlos para
reducir deadlocks. Según el comando se bloquean curso, grupo, alumno, profesor,
aula, asignatura y/o sesión.

La transferencia lee los grupos activos antes del lock, bloquea alumno y grupos
y vuelve a leer. Si la composición cambió, aborta. La creación de sesión hace lo
mismo con las listas efectivas de docentes y alumnos.

Estos locks protegen escritores que respetan el mismo protocolo. Las
restricciones únicas, FK, exclusión GiST y versiones son la última barrera; un
escritor legacy que no incremente `organizationVersion` ni use locks debe
considerarse un riesgo de convivencia y vigilarse como integración obsoleta.

El controlador de asignaturas redirige los comandos legacy identificados
mediante respuesta `410`. Tras la apertura, cualquier consumidor que reciba
ese código debe migrarse a la ruta canónica; un método antiguo que siga en el
servicio pero no sea alcanzable no es un escritor activo, mientras que una ruta
o job vivo que lo invoque requiere corrección operativa.

### 8.2 Bloqueo y aislamiento en la réplica docente

Cada docente usa `SERIALIZABLE`, `FOR UPDATE` sobre
`secretaria.teachers`/`public.users`/ficha pública y un advisory lock específico
para asignar `employeeNumber`. La unicidad de `public.teachers.employeeNumber`
y las restricciones de la migración 047 son la garantía final.

Los errores SQL `40001`/`40P01` se devuelven como `CONCURRENT_UPDATE`, reintentable;
`23505` se traduce a `DUPLICATE_LINK`. Nunca se cambia automáticamente una
identidad incompatible.

### 8.3 Evidencia de carreras PostgreSQL reales

El script
`backend/scripts/academic-organization-concurrency-check.js` se ejecutó contra
la copia aislada `mw_academic_behavior_20260901_1628`, con guard que rechaza
cualquier base sin prefijo `mw_academic_behavior_`. En dos conexiones
competidoras se observó:

- snapshot de asistencia: la segunda transacción esperó `Lock`, fue rechazada
  con `23514` y quedó exactamente una fila;
- pertenencia temporal: la segunda transacción esperó `Lock`, fue rechazada con
  `23P01` y quedó exactamente una fila.

El cleanup terminó sin residuos y el verificador posterior mantuvo sus siete
métricas a cero. La copia temporal se eliminó (`remaining=0`); producción y el
backup no cambiaron. Esta evidencia prueba las dos carreras descritas, sin
extenderse por inferencia a *fault injection* del procesador outbox.

## 9. Idempotencia y previsualizaciones caducadas

Las mutaciones académicas usan la cabecera `Idempotency-Key` de 8 a 120
caracteres. El alcance único es `(actorUserId, command, key)`:

- misma clave + mismo cuerpo + operación completada: devuelve la respuesta
  guardada;
- misma clave + cuerpo distinto: `409`;
- operación todavía en curso: `409`;
- otra clave: es otra intención de negocio.

La fila de idempotencia se crea en la misma transacción, por lo que un rollback
de negocio también la revierte. `previewHash` no sustituye a la clave: el hash
demuestra que el impacto revisado sigue vigente; la clave evita repetir la
mutación cuando se pierde la respuesta.

Regla del cliente: ante timeout, reintentar el mismo cuerpo con **la misma
clave**. Generar una clave nueva al volver a pulsar no recupera la respuesta
anterior. El frontend genera claves por acción; la persistencia de la clave
durante reintentos de red se mantiene como escenario de regresión y
resiliencia del cliente.

En la réplica docente, `(correlationId, secretariaTeacherId)` exitoso cumple la
misma función. El segundo intento devuelve `new_state` con `replayed = true`.
Un lote reutiliza la correlación de su preview al confirmar.

## 10. Entrega en tiempo real

El outbox ofrece desacoplamiento transaccional:

```text
mutación + auditoría + outbox --COMMIT--> polling
                                           ├─> notification persistente
                                           └─> WebSocket de invalidación
```

`SKIP LOCKED` permite varias réplicas del backend. Al reclamar un evento, el
procesador renueva `availableAt` como un *lease* de cinco minutos; también
reclama filas `processing` cuyo lease haya vencido. Los fallos vuelven a
`failed` tras `15 segundos × intento`, con cap teórico de una hora y máximo
efectivo de 150 segundos bajo el límite actual. La reclamación excluye filas
con 10 intentos y una entrega que alcanza ese máximo pasa a `dead_letter`; la tarea
horaria también normaliza a `dead_letter` cualquier `failed`/`processing`
agotado.

Antes de emitir el WebSocket se inserta una notificación persistente por
destinatario. La unicidad parcial `(sourceEventId, userId)` hace idempotente esa
persistencia cuando el evento se recupera. Después se emite
`academic_updated`; el cliente eleva `mw:academic-updated` y recarga desde el
servidor, por lo que una emisión repetida solo provoca otra invalidación. La
recuperación de lease y el orden persistencia→WebSocket están cubiertos por
pruebas unitarias; inyectar una caída real entre cada paso sigue siendo una
prueba complementaria de resiliencia, no una incidencia observada en la
ventana productiva.

La limpieza horaria borra únicamente idempotencias completadas vencidas y
eventos `processed` con más de 90 días, por lotes limitados. Conserva
notificaciones, auditoría y dead letters. La decisión operativa predeterminada
es investigar/reparar un dead letter; no existe descarte silencioso.

## 11. Calendario lectivo y asistencia

`academic_calendar` y `calendar_events` no se fusionan. Solo el primero alimenta
`nonTeachingDates`: una entrada activa de tipo `holiday` o `no_classes` con
`affectsClasses = true` suprime la ocurrencia base. `exam_day`,
`special_event`, `teacher_meeting` y `parent_meeting` no la suprimen aunque
lleven esa marca. Las excepciones administrativas explícitas pueden crear una
reprogramación autorizada en un día no lectivo. Crear, editar o archivar el
calendario lectivo es admin, versionado, idempotente, auditado y notificado; la
lectura administrativa se permite a admin/profesor.

La asistencia diaria legacy continúa sin cambios. La nueva asistencia por
sesión primero autoriza al actor y la pertenencia efectiva, después resuelve la
ocurrencia real; así una sesión ajena no sirve como oráculo. El guardado:

1. acepta 1–100 alumnos únicos y una fecha no futura;
2. exige `expectedSessionVersion` y `expectedGroupVersion`, bloquea
   sesión+fecha y alumnado, y revalida sesión/grupo/curso y docente efectivo,
   incluidos sustitutos de la ocurrencia;
3. exige que cada alumno perteneciera al grupo en `[desde,hasta)`;
4. exige `expectedVersion` al corregir una fila existente;
5. guarda snapshot de hora, aula, zona y `responsibleTeacherIds` de la
   ocurrencia efectiva;
6. audita por alumno y genera un solo evento de outbox para el lote.

Admin puede corregir otro curso no archivado; un profesor solo el curso actual
y una sesión donde sea docente efectivo. Estudiante y familia tienen lectura
limitada a sí mismos/alumno vinculado y a una pertenencia válida en esa fecha.

Además de las suites de servicio, el SQL conductual aislado
`2026-09-01-academic-organization.behavior.sql` emitió
`academic_behavior_passed=12` y, tras su `ROLLBACK`,
`academic_behavior_rollback=clean`. Ejercitó alta válida, corrección de estado,
snapshot inmutable, pertenencia requerida, contexto común por ocurrencia, fecha
dentro del curso, docentes existentes, FK compuesta, exclusión temporal y
`RESTRICT` del docente. No dejó datos sintéticos persistentes.

## 12. Conservación de historial

### Lo que sí se conserva por diseño

- Los IDs de `subject_assignments` existentes no cambian.
- Las pertenencias anteriores no se borran: se cierran o rechazan con fecha,
  actor, motivo, versión, origen/destino y `transferId`.
- Las excepciones no reescriben la serie horaria.
- `attendance_session_records` no reinterpreta una ocurrencia tras cambios de
  horario: su contexto y snapshot quedan inmutables.
- Calificaciones y entradas de expediente que ya referencian
  `subjectAssignmentId` siguen apuntando al grupo original.
- La tabla de roster vigente cambia, pero no se usa como historia.
- Cada comando anexa un eslabón inmutable a `academic_audit_logs` y su contexto.
- La réplica docente conserva una auditoría inmutable independiente en
  `secretaria.teacher_replication_audit`.

### Límites que no deben ocultarse

- `attendance_records` sigue siendo asistencia diaria legacy y no adquiere
  grupo/sesión retroactivamente. Su limitación histórica se acepta y no se
  corrige inventando contexto.
- `attendance_session_records` sí conserva sesión, grupo, curso y el snapshot
  plural inmutable `responsibleTeacherIds`; una transferencia posterior no
  cambia esa atribución. `responsibleTeacherId` y `markedByUserId` identifican
  la última marcación/corrección y sí pueden evolucionar con otra corrección
  auditada.
- No todos los módulos legacy consultan aún la tabla temporal. Los consumidores
  del roster actual dependen de que `subject_assignment_students` esté
  sincronizada.
- `subject_group_memberships` es temporal, no inmutable: cerrar una pertenencia
  actualiza su fila. La inmutabilidad probatoria está en el libro de auditoría.
- No hay comando de “deshacer borrando”. Una corrección posterior debe ser otra
  transición motivada que conserve el estado anterior.

La integridad de la cadena puede comprobarse, con rol admin, mediante
`GET /api/evaluations/audit-log/verify`. La evidencia solo debe registrar
`valid`, `total` y, si falla, un identificador técnico; nunca copiar el contenido
de auditoría a un ticket general.
