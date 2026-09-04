# Tareas recurrentes + entregas de alumnos a Google Drive

> Diseño aprobado en conversación (brainstorming path: architectural). No es spec-first-then-code:
> nace de una investigación exhaustiva del módulo `tasks` y de `google-drive.service.ts` hecha en
> sesión, con preguntas cerradas al usuario (`AskUserQuestion`) sobre las decisiones de producto.
> Este documento las fija por escrito antes de pasar a `writing-plans`.

## Resumen

Dos piezas relacionadas, ambas dentro del módulo `tasks`:

1. **Tareas recurrentes**: los profesores pueden crear una tarea que se repite (diaria L-V,
   semanal, quincenal, mensual) hasta una fecha fin, generando de golpe todas las ocurrencias como
   tareas independientes agrupadas por una serie, con edición/borrado en bloque ("esta y futuras" /
   "toda la serie").
2. **Entregas de alumnos a Google Drive**: cerrar un gap real encontrado en la investigación — hoy
   el material del profesor ya sube a Google Drive, pero las entregas de los alumnos solo se
   guardan en disco local del contenedor. Se conecta el método ya existente (pero sin usar)
   `GoogleDriveService.uploadTaskAttachment(..., 'submission', ...)` al flujo real de subida de
   entregas.

Ambas piezas comparten el mismo módulo backend (`tasks`) y se benefician mutuamente: cada
ocurrencia de una tarea recurrente es una `Task` normal con sus propias `TaskSubmission`/
`TaskSubmissionAttachment`, así que el fix de Drive aplica igual a series recurrentes que a tareas
sueltas.

## Alcance explícito (decisiones ya cerradas con el usuario)

- Recurrencia **solo para "Tarea"** (con entrega y fecha límite) — NO para "Test Yourself" (examen
  puntual, no tiene sentido recurrente) ni para "Actividad" (modelo de datos distinto, valoración
  del día a día).
- Generación: **todas las ocurrencias de golpe al crear la serie**, no un cron nocturno progresivo.
  Límite de seguridad: máximo 90 ocurrencias por serie (si el rango pedido las supera, error
  explicando que hay que acortar el rango o la fecha fin).
- Fin de serie: el profesor indica una **fecha fin** (no un número de repeticiones).
- Edición/borrado: se soporta **edición y borrado en bloque** ("esta y futuras" / "toda la serie"),
  además de poder seguir tocando cada ocurrencia individualmente como una tarea normal.
- Entregas a Drive: si Google Drive no está configurado (ausencia de credenciales, p. ej. en
  desarrollo), se mantiene el comportamiento actual de guardado local — no se rompe nada donde
  Drive no esté disponible (mismo patrón de "graceful degradation" que ya usa
  `uploadVoiceNote` en `google-drive.service.ts`).
- Fuera de alcance deliberado: no se construye el explorador tipo Google Drive completo
  (versionado, comentarios, papelera, OCR, compartir) descrito en
  `/opt/mw-panel/TASK-ATTACHMENTS-MODULE.md` — es un proyecto mucho mayor, no pedido. No se toca
  el flujo de subida del profesor (`uploadTaskAttachments`), que ya funciona.

## Modelo de datos

### Tabla nueva: `task_recurrence_series`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `teacherId` | uuid | FK a `teachers` |
| `subjectAssignmentId` | uuid | FK a `subject_assignments` (asignatura/grupo de la serie) |
| `frequency` | enum | `daily_weekdays` \| `weekly` \| `biweekly` \| `monthly` |
| `startDate` | timestamp | `assignedDate` de la primera ocurrencia |
| `endDate` | timestamp | fecha fin indicada por el profesor |
| `createdAt` | timestamp | |

### Columnas nuevas en `tasks`

- `recurrenceSeriesId` (uuid, nullable, FK a `task_recurrence_series`)
- `recurrenceIndex` (int, nullable) — orden dentro de la serie, empezando en 0

### Columnas nuevas en `task_submission_attachments`

Mismas 4 que ya tiene `task_attachments` (mismo naming, minúsculas explícitas vía `name:` en
TypeORM, para consistencia con el patrón existente):

- `drivefileid` (varchar, nullable)
- `drivefolderid` (varchar, nullable)
- `drivewebviewlink` (varchar, nullable)
- `drivedownloadlink` (varchar, nullable)

`path` ya es nullable en esta tabla — no requiere cambio.

### Migraciones

Este repo **no usa `npm run migration:run`** (la tabla `migrations` es un registro parcial e
intencionado — ver CLAUDE.md, sección "Migraciones (realidad de este repo)"). El esquema nuevo se
aplica con SQL idempotente directo vía `docker exec mw-panel-db-prod psql ...` (`CREATE TABLE IF
NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) + un `INSERT INTO migrations` registrando
el fichero de migración correspondiente (que también se escribe en
`src/database/migrations/`, aunque nunca se ejecute via `migration:run`, para dejar constancia del
cambio de esquema en el histórico de ficheros).

## Generación de la serie (backend)

Nuevo endpoint `POST /tasks/recurrence`: mismo body que `POST /tasks` (`CreateTaskDto`) + dos
campos nuevos: `frequency` (enum) y `endDate` (string ISO).

Servicio `createRecurringTaskSeries(dto, userId)`:

1. Calcula la lista de fechas de `assignedDate` para cada ocurrencia según `frequency`, desde el
   `assignedDate` inicial del DTO hasta `endDate` (inclusive):
   - `daily_weekdays`: cada día de lunes a viernes.
   - `weekly`: mismo día de la semana, cada 7 días.
   - `biweekly`: mismo día de la semana, cada 14 días.
   - `monthly`: mismo día del mes cada mes (si el mes es más corto, se usa el último día del mes —
     "clamping", igual que hace `dayjs`).
2. El offset entre `dueDate` y `assignedDate` del DTO original se conserva igual en cada ocurrencia
   (`dueDate_ocurrencia = assignedDate_ocurrencia + (dueDate_original - assignedDate_original)`).
3. Si el número de ocurrencias calculado supera 90, `BadRequestException` pidiendo acortar el
   rango.
4. Todo en una transacción de TypeORM (`dataSource.transaction(...)`):
   - Crea la fila en `task_recurrence_series`.
   - Por cada fecha calculada, llama al método `create()` ya existente en `TasksService`
     (`tasks.service.ts`), pasándole el DTO con `assignedDate`/`dueDate` ajustados — así hereda
     gratis toda la lógica ya probada: corrección de `maxPoints` para tareas con rúbrica, creación
     de `TaskSubmission` por alumno, notificaciones a familias, sincronización de criterios
     LOMLOE, soporte de asignaturas adicionales (Test Yourself multi-grupo, aunque no aplica aquí
     porque el alcance es solo "Tarea").
   - Tras crear cada tarea, actualiza `recurrenceSeriesId` + `recurrenceIndex` en la fila creada.
5. Devuelve la lista de tareas creadas (con el mismo shape que devuelve `create()` hoy, en un
   array).

## Edición y borrado en bloque

- `PATCH /tasks/recurrence/:seriesId?scope=future|all&fromTaskId=<uuid>`: aplica un
  `UpdateTaskDto` restringido a campos **compartidos** entre ocurrencias (título, descripción,
  instrucciones, notas del profesor, prioridad, tipo de valoración, `maxPoints`, `rubricId`,
  `requiresFile`, `notifyFamilies`, `categoryId`) — **nunca** `assignedDate`/`dueDate`/`status`
  individuales, que son identidad de cada ocurrencia. `scope=future` afecta a las ocurrencias con
  `recurrenceIndex >= ` la de `fromTaskId`; `scope=all` afecta a toda la serie. Reutiliza
  internamente el `update()` ya existente por cada tarea afectada (conserva sus comprobaciones de
  permisos ya probadas).
- `DELETE /tasks/recurrence/:seriesId?scope=this|future|all&fromTaskId=<uuid>`: `scope=this`
  delega directamente en el `remove()` existente sobre esa única tarea (sin cambios). `scope=future`
  y `scope=all` iteran `remove()` sobre las tareas correspondientes de la serie, conservando todas
  sus comprobaciones actuales (permisos, recálculo de notas de alumnos afectados, limpieza de
  `exam_grades`/`test_yourself_section_assignments` si aplicara).
- `GET /tasks/recurrence/:seriesId`: lista las tareas de una serie (para pintar el menú de acciones
  en bloque y saber cuántas ocurrencias hay "por delante" de una tarea dada).

## Frontend

- **`CreateWorkModal.tsx`**: para tipo "Tarea" (no Test Yourself ni Actividad) se añade un
  `Switch` "Repetir tarea". Al activarlo aparecen un `Select` de frecuencia (Diaria L-V / Semanal /
  Quincenal / Mensual) y un `DatePicker` de fecha fin. Al enviar, si está activado, se llama a
  `POST /tasks/recurrence` en vez de `POST /tasks`; el mensaje de éxito indica cuántas tareas se
  crearon (`"Se han creado N tareas"`).
- **`TrabajosTab.tsx`**: las tareas con `recurrenceSeriesId` no nulo muestran una etiqueta 🔁
  "Serie". El botón eliminar (hoy un `Popconfirm` simple) se sustituye, solo para estas tareas, por
  un menú con las 3 opciones de scope de borrado; las tareas sueltas mantienen el `Popconfirm`
  actual sin cambios.
- **`EditTaskModal.tsx`**: si la tarea pertenece a una serie, se añade un `Radio.Group` "Aplicar
  cambios a: Solo esta tarea / Esta y las futuras" antes de guardar. Según la elección, llama a
  `PATCH /tasks/:id` (como hoy, para "solo esta") o a
  `PATCH /tasks/recurrence/:seriesId?scope=future&fromTaskId=...` (para "esta y futuras").

## Entregas de alumnos → Google Drive

Estado actual (confirmado leyendo el código): `uploadTaskAttachments` (profesor, en
`tasks.service.ts`) ya sube a Google Drive vía `googleDriveService.uploadFile(...)`.
`uploadSubmissionAttachments` (alumno, mismo fichero) solo guarda el archivo en disco local
(`uploads/submissions/`) — nunca llega a la unidad compartida. Existe ya en
`google-drive.service.ts` un método `uploadTaskAttachment(buffer, fileName, mimeType,
attachmentType: 'instruction'|'resource'|'submission', taskData)` que construye exactamente la
estructura de carpetas para entregas de alumno
(`Archivos_Adjuntos/Tareas/{curso}/{grupo}/{asignatura}/{tarea}/Entregas/{alumno}`), pero al que
hoy no lo llama nadie para el caso `'submission'`.

Cambio en `uploadSubmissionAttachments`:

1. Tras guardar el archivo temporalmente en disco (necesario porque Multer ya lo hizo antes de que
   el código de servicio se ejecute), se lee el buffer del fichero temporal.
2. Se obtiene el `academicYear`, `courseName`, `subject`, `taskTitle` de la tarea (mismas
   relaciones que ya carga `uploadTaskAttachments` para el caso del profesor) y el nombre del
   alumno (`user.profile.firstName` + `lastName`, vía la relación `student.user.profile` — mismo
   patrón que otros flujos de subida a Drive en el repo, p. ej. `uploadStudentNote`).
3. Si `googleDriveService.isConfigured()` es `true`: se llama a
   `googleDriveService.uploadTaskAttachment(buffer, originalname, mimetype, 'submission',
   { academicYear, courseName, subject, taskTitle, studentName })`, se guardan
   `driveFileId`/`driveFolderId`/`driveWebViewLink`/`driveDownloadLink` en el
   `TaskSubmissionAttachment`, se pone `path = null`, y se borra el fichero temporal local tras la
   subida exitosa.
4. Si `googleDriveService.isConfigured()` es `false` (p. ej. sin credenciales en desarrollo): se
   mantiene el comportamiento actual (guardado local, `path` con la ruta), sin lanzar error — mismo
   patrón de degradación elegante que ya usa `uploadVoiceNote`.
5. La descarga (`downloadAttachment` en `tasks.service.ts`) ya soporta ambos casos de forma
   genérica (comprueba `attachment.driveFileId && attachment.driveWebViewLink`) — no requiere
   ningún cambio.

Este cambio aplica igual a las entregas de tareas recurrentes, porque cada ocurrencia generada por
`createRecurringTaskSeries` es una `Task` normal con sus propias `TaskSubmission`/
`TaskSubmissionAttachment` — no hay lógica especial de recurrencia en el flujo de entrega.

## Testing

- Backend: tests unitarios del cálculo de fechas por frecuencia (casos límite: mes con 31 días →
  clamping, quincenal cruzando meses, límite de 90 ocurrencias), siguiendo el patrón de los specs
  ya existentes en `tasks.service.*.spec.ts` (`Object.create(TasksService.prototype)` + stubs
  manuales de repositorios).
- Backend: tests de los endpoints de bloque (`scope=this|future|all`).
- Backend: test de que `uploadSubmissionAttachments` guarda los 4 campos de Drive cuando
  `googleDriveService.isConfigured()` devuelve `true`, y hace fallback a guardado local cuando
  devuelve `false`.
- Manual/smoke: crear una tarea recurrente semanal desde el navegador, comprobar que aparecen N
  tareas en el cuaderno; editar "esta y futuras"; eliminar "esta y futuras"; subir un archivo como
  alumno de prueba y verificar que aparece en la carpeta correcta de Google Drive.
