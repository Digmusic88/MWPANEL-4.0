# MW Panel — contexto técnico y handoff

> Estado observado: **4 de septiembre de 2026, Europe/Madrid**  
> Repositorio de trabajo: `/opt` (proyecto en `/opt/mw-panel`)  
> Producción: `https://plataforma.mundoworld.school`  
> Propósito: permitir que una persona nueva continúe el proyecto sin reconstruir
> decisiones, confundir sistemas legacy con los activos ni poner en riesgo datos
> académicos.

## 1. Resumen ejecutivo

MW Panel es una plataforma escolar multirol. El frontend es una SPA React/Vite;
el backend es una API NestJS/TypeORM con WebSocket; PostgreSQL es la fuente de
verdad y Redis se usa como infraestructura auxiliar. Los perfiles públicos son
`admin`, `teacher`, `student` y `family`.

La organización académica moderna está desplegada y usa como agregados
canónicos las asignaciones/grupos docentes, sesiones horarias, pertenencias
temporales, calendario lectivo, transferencias, auditoría y outbox. No se debe
crear una segunda organización escolar dentro de Secretaría.

Producción está operativa al cierre de este documento:

- nginx, backend, PostgreSQL y Redis activos;
- API pública saludable;
- proxy API y WebSocket dirigido de forma estable a `127.0.0.1:3000`;
- servicios `mw-panel.service` y `mw-panel-monitor.service` activos y habilitados;
- disco al 59 % (61 GiB libres) después de conservar las copias recientes
  verificadas y aplicar la retención segura;
- curso actual: 2026-2027;
- las 18 incidencias legacy están resueltas y auditadas; no queda ninguna
  incidencia de migración abierta.

### Fuente y artefactos reconciliados

El 3 de septiembre de 2026 se reconciliaron la fuente productiva recuperada,
Git HEAD local y los artefactos realmente desplegados. El backend y el frontend
compilan desde el árbol principal; `backend/dist` y `frontend/dist` contienen
copias exactas verificadas de los artefactos productivos. La evidencia, los
hashes, los builds de comprobación y la reversión están documentados en
`reconciliation/README.md`.

El repositorio local no tenía remoto configurado. El 4 de septiembre se
localizó y verificó el repositorio disponible en GitHub
`Digmusic88/MWPANEL-4.0`, pero su rama `main` y el historial local no comparten
ancestro y usan disposiciones distintas: GitHub contiene Secretaría en la raíz
y MW Panel bajo `MWPANEL/`, mientras el checkout productivo usa
`/opt/mw-secretaria` y `/opt/mw-panel`. No fusionar ni empujar sobre `main`
hasta crear un commit de reconciliación sobre la rama remota y validar su árbol.
La fuente reconciliada conserva todos los archivos del Git local y, cuando
producción contenía lógica adicional, usa una unión que no descarta ninguna de
las dos ramas.

El HEAD observado es `ca51716f8546d931834c63e6bb403dfa532b24f3`
(`fix(incident-recovery): restore class-groups controller/service + family-access`),
en rama `master`. El repositorio tiene numerosos cambios y archivos no
rastreados. Tratar `git status` como información crítica, no como ruido.

### Release de asistencia del 3 de septiembre de 2026

- Backend activo: imagen `mw-panel_backend:attendance-first-period-20260903-1930`
  (también etiquetada como `mw-panel_backend:latest`).
- Rollback de backend: imagen
  `mw-panel_backend:rollback-attendance-20260903-1930` y contenedor detenido
  `mw-panel-backend-prod-rollback-20260903-1930`.
- Rollback de frontend:
  `/opt/mw-panel/frontend-dist-rollback-attendance-20260903-1930`.
- Backup integral restaurable previo:
  `/opt/backups/mw-panel-full-20260903-190042` (16/16 checksums y restauración
  PostgreSQL de prueba con 297 tablas).
- No se aplicaron migraciones: el cambio reutiliza horario, grupos, peticiones y
  notificaciones existentes.
- Verificación: 47 pruebas backend de asistencia/permisos; 12 pruebas frontend
  focales; builds backend/frontend; candidato saludable en puerto alternativo;
  producción con health, SPA, assets JavaScript, autorización 401 y handshake
  Socket.IO correctos.

## 2. Qué documento prevalece

Orden de confianza recomendado:

1. esquema y restricciones de PostgreSQL de producción;
2. imagen y frontend realmente desplegados;
3. pruebas y documentación de `docs/academic-organization/`;
4. código fuente, una vez reconciliado con los artefactos anteriores;
5. `ARCHITECTURE.md`, `DEPLOY.md`, scripts históricos y
   `docker-compose.prod.yml`, que contienen información obsoleta.

No aceptar como cierto un flujo solo porque aparece en una pantalla, nombre de
archivo, comentario o documento antiguo. Seguir siempre UI → API → permisos →
servicio → transacción → tablas → proyecciones → vistas consumidoras.

## 3. Arquitectura activa de producción

```text
Navegador
   │ HTTPS / Socket.IO
   ▼
nginx del sistema :443
   ├── /, /assets/* ─────► /opt/mw-panel/frontend-dist
   ├── /uploads/* ───────► /opt/mw-panel/backend/uploads
   ├── /api/* ───────────► 127.0.0.1:3000
   └── /socket.io/* ─────► 127.0.0.1:3000
                              │
                              ▼
                   mw-panel-backend-prod
                     ├── PostgreSQL 15
                     └── Redis 7
```

| Componente | Implementación activa | Observaciones |
|---|---|---|
| Frontend | nginx del host + `/opt/mw-panel/frontend-dist` | No depende de `mw-panel-frontend-prod`. |
| API | contenedor `mw-panel-backend-prod`, puerto local 3000 | Imagen observada: `mw-panel_backend:latest`, saludable y sin reinicios. |
| Base de datos | `mw-panel-db-prod`, PostgreSQL 15 | Puerto 5432 publicado solo en loopback. |
| Redis | `mw-panel-redis-prod`, Redis 7 | Puerto 6379 publicado solo en loopback. |
| Proxy/TLS | nginx del sistema | Configuración: `/etc/nginx/sites-enabled/mw-panel.conf`. |
| Tiempo real | Socket.IO en el backend | Salas por usuario; evento académico `academic_updated`. |
| Métricas | Prometheus, Grafana y exporters | Contenedores separados; Grafana bajo `/grafana/`. |
| Supervisión | systemd + `/opt/mw-panel/monitor-mwpanel.sh` | Intervalo de 30 segundos. |
| Arranque | `mw-panel.service` | Arranca por nombre DB, Redis y backend ya desplegados; no construye imágenes. |

Servicios systemd relevantes:

- `mw-panel.service`: activo/habilitado; inicia contenedores existentes.
- `mw-panel-monitor.service`: activo/habilitado; comprueba DB, Redis, backend,
  API y nginx.
- `mw-panel-healthcheck.timer`: cada 10 minutos.
- `mw-panel-backup.timer`: diario.

## 4. Stack y estructura del repositorio

### Backend

- Node.js/NestJS 10.
- TypeScript.
- TypeORM 0.3 con `synchronize: false`.
- PostgreSQL 15.
- JWT de acceso y refresh token, Passport y guards globales.
- Socket.IO para notificaciones y revalidación académica.
- Jest para pruebas.
- Servicios programados con `@nestjs/schedule`.

Rutas principales:

```text
/opt/mw-panel/backend/src/
├── app.module.ts
├── config/
├── common/
│   ├── guards/
│   ├── middleware/
│   ├── interceptors/
│   └── family-access/ y teacher-access/
├── database/
│   ├── migrations/
│   ├── migrations-sql/
│   ├── data-source.ts
│   └── operational-data-source.ts
└── modules/
```

Módulos funcionales destacados: autenticación, usuarios, estudiantes,
profesores, familias, grupos, asignaturas, horarios, años académicos,
organización académica, asistencia, expediente, calificaciones, evaluaciones,
cuaderno, tareas, actividades, recursos, comunicaciones, claustro, tutoría,
DUA, currículo, informes y configuración.

La existencia de un directorio bajo `modules/` no implica que esté registrado
en el `AppModule` de la versión activa. Verificar importación y rutas compiladas.

### Frontend

- React 18 + TypeScript + Vite.
- Ant Design 5 como base visual.
- React Router 6.
- Axios para API.
- Zustand persistido para autenticación (`mw-panel-auth`).
- React Query presente, aunque no todos los flujos lo usan.
- Socket.IO client para actualizaciones.
- Vitest/Testing Library en las ramas y artefactos modernos; el
  `frontend/package.json` actual debe reconciliarse porque no declara todos los
  scripts usados por las suites recientes.

Estructura principal:

```text
/opt/mw-panel/frontend/src/
├── components/
├── config/
├── hooks/
├── pages/
│   ├── admin/
│   ├── teacher/
│   ├── student/
│   ├── family/
│   └── shared/
├── services/
├── store/
├── types/
└── utils/
```

## 5. Seguridad, identidad y privacidad

### Identidad

- `users` es la identidad base.
- `user_profiles` contiene la información de perfil.
- `teachers`, `students` y `families` añaden el contexto de rol.
- Los cuatro roles públicos son `admin`, `teacher`, `student` y `family`.
- El backend enriquece el usuario autenticado con el identificador de profesor,
  alumno o familia correspondiente.

### Controles obligatorios

- `JwtAuthGuard` y `RolesGuard` están instalados globalmente.
- Solo las rutas marcadas explícitamente como públicas omiten JWT.
- Cada servicio debe volver a validar alcance: el rol o un UUID enviado por el
  cliente nunca autorizan por sí mismos una operación.
- El acceso familiar debe comprobar el vínculo legal con el alumno.
- El acceso docente debe comprobar asignación, grupo y capacidad efectiva.
- No registrar nombres, correos, tokens, motivos reales ni datos académicos de
  menores en logs técnicos o evidencias.
- La autorización debe probarse por URL directa y API, no solo ocultando botones.
- `RgpdGroupingInterceptor` reduce datos de agrupación expuestos a familias y
  alumnado; revisar su efecto antes de añadir campos a una respuesta.

### Estado de cierre de curso

`ClosureMiddleware` aplica el cierre en backend y el frontend usa
`useClosureStatus`. El 3 de septiembre de 2026 `closure_mode_enabled=false`.
Cuando se active, las listas permitidas se configuran por rol; no asumir que
mostrar una ruta en el menú basta para abrir su API.

## 6. Fuente de verdad académica

### Decisión principal

MW Panel (`public.*`) es la fuente de verdad para organización escolar.
Secretaría mantiene su dominio operativo propio, pero no otra copia editable de
grupos, horarios o matrículas escolares.

### Entidades canónicas

| Concepto | Fuente canónica | Notas |
|---|---|---|
| Curso académico | `academic_years` | Uno actual; históricos deben archivarse explícitamente. |
| Asignatura | `subjects` | Catálogo por curso; `color` nullable y validado como `#RRGGBB`. |
| Grupo/asignación activa | `subject_assignments` | Agregado consumido por cuaderno, notas, expediente y horario. |
| Autorización docente | `teaching_assignments` | Capacidades y vigencia del profesor. No es la clase en sí. |
| Docentes adicionales | `subject_group_teachers` | Titular, apoyo o sustitución con vigencia. |
| Pertenencia del alumno | `subject_group_memberships` | Temporal e histórica; nunca sobrescribir como lista. |
| Compatibilidad roster | `subject_assignment_students` | Proyección del roster vigente; no es la fuente temporal. |
| Horario | `schedule_sessions` | Intervalos reales, vigencia, recurrencia y estado. |
| Excepciones | `schedule_session_exceptions` | Cancelación, sustitución o reprogramación puntual. |
| Calendario lectivo | `academic_calendar` | Solo entradas lectivas activas y aplicables suprimen clases. |
| Transferencias | `academic_transfer_requests` | Solicitud/aprobación cuando un profesor no puede mover unilateralmente. |
| Auditoría | `academic_audit_contexts` + auditoría general | Actor, motivo, fecha efectiva, antes/después y correlación. |
| Eventos | `academic_outbox_events` | Publicación posterior al commit; reintentos y dead letter. |
| Asistencia por sesión | `attendance_session_records` | Snapshot histórico de la ocurrencia. |
| Asistencia legacy | `attendance_records` | Se conserva separada; no reescribir durante migraciones. |

### Vocabulario de la pasarela

1. **Asignación docente:** autoriza a un profesor a trabajar con una asignatura,
   curso, vigencia, franjas/aulas y capacidades concretas.
2. **Grupo docente:** materializa el grupo real de esa asignatura; enlaza
   profesor, alumnado, cuaderno, notas, recursos y sesiones.
3. **Sesión:** bloque horario concreto del grupo, con día, inicio, fin, aula,
   vigencia y recurrencia.

El flujo administrativo recomendado parte del horario semanal: seleccionar
asignatura, profesor, grupo y sesiones dentro de una pasarela guiada. El sistema
puede reutilizar una asignación/grupo existentes, pero nunca debe crear registros
parciales si falla un paso.

## 7. Reglas de negocio críticas

### Intervalos y conflictos

- El reloj canónico es `startTime`/`endTime`; `timeSlot` es ancla o compatibilidad.
- Se permiten duraciones arbitrarias (30, 40, 45, 60 minutos, etc.).
- Dos intervalos contiguos no chocan; un solapamiento parcial sí.
- Considerar día, vigencia, curso, recurrencia, paridad, cancelaciones,
  sustituciones, profesor, alumno y aula.
- Las excepciones autorizadas son explícitas, limitadas, auditadas y revocables.
- La zona horaria del centro es `Europe/Madrid`.

### Pertenencias y transferencias

- Una pertenencia tiene entrada y salida efectivas, actor, motivo, origen,
  destino, curso, estado y versión.
- No borrar físicamente el historial al mover un alumno.
- La confirmación vuelve a calcular conflictos dentro de la transacción; una
  previsualización no es autorización.
- El lote usa idempotencia y control de versiones.
- Si el grupo origen pertenece a otro profesor, el profesor solicitante crea
  una solicitud; administración puede resolver con autoridad superior.
- Las operaciones deben ser atómicas y proteger carreras concurrentes.

### Conservación del expediente

Asistencias, ausencias, retrasos, calificaciones, tareas, entregas, evidencias,
observaciones y autoría conservan grupo, profesor, curso, periodo y fecha
originales. No copiar automáticamente registros antiguos al cuaderno activo del
nuevo grupo ni reasignarlos retroactivamente.

### Tutoría y asistencia

- Ser profesor de una asignatura no convierte al usuario en tutor del grupo base.
- La UI debe separar **grupo tutorizado** y **otros grupos docentes**.
- El permiso de marcar/editar la asistencia diaria corresponde al profesor de
  la primera sesión efectiva del grupo en la fecha elegida. Si el grupo aún no
  tiene horario ese día, el tutor actúa como respaldo para no bloquear el flujo.
- Una solicitud de justificación se dirige conjuntamente al tutor y al profesor
  de esa primera sesión (sin duplicar destinatario si son la misma persona).
  Ambos pueden resolverla, pero la petición se bloquea en transacción: la
  primera respuesta gana y la segunda recibe un conflicto explicativo.
- Al resolver, todos los avisos vinculados se descartan dentro de la misma
  transacción y, después del commit, se recalculan los contadores y se emite una
  invalidación WebSocket a ambos destinatarios. Así desaparece en las dos
  sesiones abiertas sin esperar al sondeo periódico.
- La autoridad se valida en backend con la fecha y la pertenencia real del
  alumno al grupo; el `classGroupId` que envía el navegador no concede permiso.

## 8. API académica moderna

Prefijo principal: `/api/academic-organization`.

Grupos funcionales:

- `POST /classes`: alta orquestada desde la pasarela.
- `GET/POST/PATCH/DELETE /teaching-assignments`: autorizaciones y ciclo de vida.
- `GET/POST/PATCH /groups`: grupos, activación, finalización y archivado.
- `GET /groups/:id/context`: ficha contextual.
- `GET /groups/:id/student-pool`: bolsa general autorizada.
- `POST /groups/:id/memberships/*`: preview/confirm individual y por lote.
- `POST/PATCH /groups/:id/teachers/*`: titularidad y co-docencia.
- `GET/POST/PATCH /sessions`: sesiones e impacto.
- `POST /sessions/:id/exceptions`: excepciones de calendario/horario.
- `GET/POST /sessions/:id/attendance`: asistencia por ocurrencia.
- `POST /conflict-exceptions`: autorización excepcional.
- `GET/POST /transfer-requests`: aprobación o rechazo.
- `GET /audit`: consulta administrativa.
- `GET/POST /membership-migration-issues`: resolución física de legacy.
- `/api/academic-calendar`: calendario lectivo versionado.

Lecturas personales:

- `/api/schedules/teacher/current`;
- `/api/schedules/student/current`;
- `/api/schedules/student/current/weekly-hours`;
- horario familiar por hijo, validado en servidor.

## 9. Funcionalidades implementadas recientemente

### Organización académica

- Pasarela explicativa: asignación docente → grupo docente → sesión.
- Creación de clases desde horario semanal.
- Vista tabla y vista semanal típica.
- Bloques a escala temporal real, sin huecos artificiales entre clases
  contiguas.
- Movimiento y redimensionamiento al minuto; apoyo a duraciones no uniformes.
- Edición de día, aula, horas y profesor.
- Búsqueda de asignaturas y profesores.
- Gestión de grupos, capacidades y alumnado.
- Bolsa general del centro filtrada por alumnos activos y ámbito autorizado.
- Preview y confirmación atómica de altas y transferencias.
- Resolución administrativa de incidencias legacy.
- Acceso contextual desde clases a asistencia, cuaderno, recursos y datos del
  grupo según rol.
- Protección de borrado: los elementos con historia se archivan/finalizan.

### Horarios personales y color de asignatura

- Horario semanal compartido para profesor y alumno.
- Escala de tiempo real, carriles de solape, leyenda textual y tarjetas
  interactivas.
- Adaptación móvil por días.
- Color único en `subjects.color`, no copias por usuario.
- Selector de color en administración.
- Propagación por API y evento `academic_updated` a usuarios afectados.
- Los colores automáticos siguen siendo fallback cuando `color IS NULL`.

Al corte hay 100 asignaturas y **ningún color personalizado guardado**; la UI
usa la paleta automática hasta que administración guarde uno.

### Años académicos

- Curso 2026-2027 activado como actual.
- Rollover seguro sin copiar matrículas automáticamente.
- Cierre/archivo diseñado para sacar datos antiguos del trabajo diario sin
  destruir expediente.
- Acceso docente a horario y organización permitido según configuración de
  cierre.

### Claustro

- Comentarios por punto del día, autor y hora.
- Respuestas en hilo.
- Edición/eliminación según autor y administración.
- Cierre manual de reuniones.
- Movimiento de puntos pendientes entre reuniones.
- Migraciones 1792720000000 y 1792730000000 aplicadas.

### Tareas y entregas

- Series recurrentes (`daily_weekdays`, `weekly`, `biweekly`, `monthly`).
- Edición y borrado por serie.
- Adjuntos de entregas almacenables en Google Drive sin exigir ruta local.
- Migraciones 1793020000000 y 1793030000000 aplicadas.

### Usuarios inactivos

- Los alumnos dados de baja se excluyen del trabajo activo en grupos, notas,
  cuaderno, asistencia, expedientes, apuntes, mensajería, tareas y rosters.
- El histórico no se elimina.

### Integración con Secretaría

- Identidad escolar canónica en MW Panel.
- Réplica de ficha docente desde Secretaría solo para identidades ya vinculadas
  y válidas; no crea usuarios públicos ni cambia roles.
- Enlace exacto del curso académico, con idempotencia y bloqueo de ambigüedad.
- Secretaría conserva grupos de academia en su propio dominio.

## 10. Estado agregado de datos al 3 de septiembre de 2026

No incluir en este documento UUID, nombres, correos ni datos académicos de
personas. Conteos observados:

| Métrica | Valor |
|---|---:|
| Tablas públicas | 237 |
| Administradores | 1 |
| Profesores | 12 |
| Alumnos | 85 |
| Familias | 118 |
| Asignaturas | 100 |
| Colores personalizados | 0 |
| `subject_assignments` | 22 |
| Asignaciones no archivadas | 22 |
| Sesiones | 4 |
| Sesiones activas | 4 |
| Pertenencias canónicas | 105 |
| Pertenencias activas abiertas | 105 |
| Autorizaciones docentes activas | 1 |
| Incidencias legacy abiertas | 18 |
| Eventos académicos procesados | 15 |

Cursos visibles observados:

- 2026-2027: actual, no archivado;
- 2025-2026: no actual, pero todavía no archivado;
- 2024-2025: no actual, pero todavía no archivado.

## 11. Migraciones

### Estado aplicado

Últimas migraciones registradas en producción:

```text
1793030000000 AllowDriveOnlySubmissionAttachments
1793020000000 CreateTaskRecurrenceSeries
1793010000000 AddSubjectScheduleColor
1793000002000 AcademicTransferSourceDecisions
1793000001000 AcademicSessionCanonicalClockTimes
1793000000000 AcademicOrganizationCore
1792730000000 AddAgendaCommentDeletion
1792720000000 CreateStaffMeetingAgendaComments
```

### Regla operativa

La instalación tiene un ledger histórico incompleto respecto al directorio de
migraciones. Por eso se creó `operational-data-source.ts`: solo debe cargar
migraciones futuras revisadas explícitamente. No ejecutar el catálogo completo
legacy contra producción.

### Estado reconciliado

El `package.json` recuperado usa el datasource operativo y el manifiesto incluye
las migraciones aplicadas hasta 179303. Antes de cualquier migración nueva aún
es obligatorio ejecutar `migration:show` contra una restauración aislada,
confirmar que producción solo ve la migración esperada, crear backup restaurable
con checksum y verificar el ledger después de aplicarla.

## 12. Pruebas y evidencia existente

La organización académica cuenta con pruebas unitarias, integración y
PostgreSQL real para:

- intervalos, vigencia, recurrencia, paridad y excepciones;
- permisos e IDOR;
- bolsa de alumnos;
- lotes de pertenencias;
- transferencias y carreras concurrentes;
- sesiones y reloj canónico;
- calendario lectivo;
- asistencia por sesión y snapshots;
- lifecycle, auditoría, idempotencia y outbox;
- migración/resolución de pertenencias legacy.

Las pruebas de cierre documentadas están en
`docs/academic-organization/pruebas-evidencias-riesgos.md`. El cierre del 1 de
septiembre registró 240 suites/1400 pruebas backend y pruebas focales frontend,
Secretaría, concurrencia PostgreSQL y Cypress. Estas cifras son evidencia de
esa release, no garantía automática sobre el árbol divergente actual.

La mejora de horarios/colores pasó, antes de su despliegue:

- 22 pruebas backend focales;
- 13 pruebas frontend focales;
- compilación backend y frontend;
- migración real en base desechable con aceptación/rechazo y rollback;
- smoke con cuatro sesiones reales en profesor y alumno;
- revisión visual escritorio/móvil.

Evidencia visual: `/opt/mw-panel/visual-evidence/schedule-colors-20260902/`.

## 13. Convenciones de implementación

### Backend

- Controlador delgado; lógica de permisos/transacción en servicio.
- DTOs con `class-validator`; no confiar en tipos TypeScript del cliente.
- Motivo administrativo obligatorio para cambios sensibles.
- Separar fecha efectiva de `createdAt`/`updatedAt`.
- Toda operación multiagregado dentro de una transacción.
- Idempotency key y versión esperada en operaciones repetibles/concurrentes.
- Outbox después del commit; nunca notificar una operación fallida.
- Archivo/finalización antes que borrado físico cuando exista historia.
- Logs sin PII; usar correlación e identificadores técnicos solo donde sea
  imprescindible.

### Frontend

- Componentes compartidos para comportamientos comunes, no duplicar por rol.
- Ant Design y tokens/paleta de Mundo World.
- Responsive desde móvil, sin scroll horizontal global.
- Foco visible, navegación por teclado, controles táctiles y texto junto al
  color/icono.
- Estados explícitos de carga, vacío, error y éxito.
- Errores de API traducidos a mensajes accionables.
- Los modales deben devolver el foco antes de ocultarse; evitar `aria-hidden`
  sobre un descendiente enfocado.
- Una actualización optimista nunca sustituye la validación final del servidor.

### Fechas y horarios

- Zona del centro: `Europe/Madrid`.
- Fechas de vigencia académica en formato de fecha, no timestamps visuales.
- Hora canónica con precisión de minuto.
- Intervalo semiabierto: fin de una clase puede coincidir con inicio de otra.

### Git y artefactos

- No versionar secretos, `.env`, tokens ni dumps con datos personales.
- No desplegar desde un worktree sucio sin inventario exacto.
- No tratar `dist` como sustituto permanente de fuente.
- Conservar un rollback de imagen y frontend por release, con nombre fechado.
- Registrar imagen/digest, hash del frontend, migraciones y pruebas de cada
  despliegue.

## 14. Decisiones tomadas

1. **MW Panel es la fuente de verdad escolar.** Evita sincronización bidireccional
   ambigua con Secretaría.
2. **`subject_assignments` se extiende, no se reemplaza.** Ya lo consumen
   cuaderno, notas y expediente.
3. **Pertenencias temporales.** Una lista sobrescrita no puede reconstruir la
   trayectoria del alumno.
4. **Horario por intervalos reales.** Las rejillas de 30 minutos son una guía
   visual, no la duración contractual.
5. **Transferencia atómica.** Cerrar origen y abrir destino forman una única
   operación.
6. **Solicitud entre profesores.** Un docente no obtiene autoridad sobre el
   grupo de otro; administración conserva rango superior.
7. **Histórico inmutable en contexto.** No mover retroactivamente notas o
   asistencia al grupo nuevo.
8. **Color en asignatura.** Profesor, alumno y familia deben leer la misma
   propiedad, con fallback automático.
9. **Frontend estático en nginx del host.** Se eliminó la dependencia operativa
   del contenedor frontend.
10. **Proxy por loopback.** No usar IP interna Docker fija en nginx.
11. **Arranque sin rebuild.** systemd inicia contenedores desplegados; no ejecuta
    Compose ni sustituye imágenes durante un reinicio.
12. **Migraciones por manifiesto explícito.** No reproducir el historial legacy
    sobre una instalación existente.

## 15. Decisiones descartadas

- Mantener grupos/horarios escolares editables en MW Panel y Secretaría a la vez.
- Usar `subject_assignment_students` como único historial de pertenencia.
- Eliminar y recrear un grupo cuando cambia profesor u horario.
- Copiar notas/asistencia al grupo destino.
- Autorizar operaciones solo ocultando botones.
- Permitir que el profesor elija alumnos fuera de su ámbito sin control de
  servidor.
- Asumir bloques fijos de 30 o 60 minutos.
- Ocultar conflictos mediante una excepción global.
- Borrar físicamente grupos, reuniones o años con datos.
- Construir imágenes automáticamente durante el arranque del servidor.
- Apuntar nginx a una IP efímera de Docker.
- Usar datos simulados como resultado productivo.
- Aplicar el catálogo histórico completo de migraciones en producción.

## 16. Bugs y riesgos conocidos

### P0 — resolver antes del próximo despliegue

1. **Git remoto ausente y worktree compartido muy sucio.** La fuente y los
   artefactos locales ya están reconciliados, pero el repositorio no tiene remoto
   configurado y conserva miles de archivos no rastreados recuperados. Crear una
   rama/commit de release revisado antes del próximo despliegue; no resetear,
   limpiar ni hacer checkout destructivo.

### P1 — operación y datos

1. **18 pertenencias legacy abiertas.** Deben resolverse desde la UI auditada;
   nunca escoger destino por heurística silenciosa.
2. **Años antiguos no archivados.** 2025-2026 y 2024-2025 siguen con
   `isArchived=false`; pueden contaminar selectores que filtren solo por archivo.
3. **Ajustes globales de curso obsoletos.** `system_academicYearStart/End` aún
   apuntan a 2025-2026 aunque `academic_years` marca 2026-2027 como actual.
4. **Healthcheck legacy.** `/opt/mw-panel/health-check.sh` exige el contenedor
   `mw-panel-frontend-prod`, que ya no es parte de la ruta activa. El timer puede
   informar fallo aunque la web funcione.
5. **Backup legacy.** `/opt/mw-panel/backup.sh` usa `docker compose exec` sin
   `WorkingDirectory` en la unidad systemd y debe validarse con una restauración;
   no asumir que el timer diario produce copias recuperables.
6. **`docker-compose.prod.yml` no representa producción.** Intenta construir
   imágenes antiguas y un frontend en contenedor. El 3 de septiembre falló al
   buscar `backend/uploads` durante build. No usar para recuperación.
7. **`deploy-with-cache-bust.sh` no es atómico.** Copia dentro del directorio
   público existente y además compilaría desde fuente divergente. No ejecutarlo
   hasta corregir ambas cosas.

### P2 — UX y cobertura

1. Extender el horario visual nuevo a familias.
2. Unificar el bloque legacy “Horario de tarde (Academia)” con el componente
   semanal nuevo.
3. Validar visualmente muchas asignaturas, solapes, jornadas largas y textos
   extremos con datos controlados.
4. Completar una prueba E2E de actualización de color con dos sesiones abiertas.
5. Revisar foco de tabs/modales restantes por avisos `aria-hidden`.

## 17. Incidencia 502 del 3 de septiembre de 2026

### Causa

Después de reiniciar el servidor, Docker reasignó la IP del backend. nginx tenía
`proxy_pass http://172.19.0.4:3000`, por lo que `/api/auth/login` devolvía 502
aunque el backend estaba sano en loopback.

### Corrección

- `/api/` y `/socket.io/` apuntan ahora a `127.0.0.1:3000`.
- `mw-panel.service` inicia contenedores existentes por nombre y no usa Compose.
- el monitor comprueba solo DB, Redis y backend; comprueba el vhost real de
  nginx y recarga nginx del sistema cuando corresponde;
- el estado Docker `starting` se considera periodo de gracia, evitando bucles
  de reinicio.

### Verificación

- health público 200;
- login inválido 401, confirmando que llega a autenticación y no al proxy 502;
- handshake/polling Socket.IO 200;
- dos ciclos del monitor completamente saludables;
- backend sin reinicios.

## 18. Runbook seguro para continuar

### Antes de tocar código

1. Leer este archivo y `docs/academic-organization/README.md`.
2. Ejecutar un inventario de `git status`; no descartar nada.
3. Comparar fuente con `/app/dist` del contenedor y con `frontend-dist`.
4. Identificar qué cambios no rastreados pertenecen a la release actual.
5. Crear una rama de reconciliación y preservar copias de los artefactos activos.

### Reconciliación completada

La recuperación y la comparación de fuente, Git y artefactos se completaron el
3 de septiembre de 2026. Consultar `reconciliation/README.md` antes de continuar.
Para publicar una nueva versión todavía se debe crear un commit de release
revisado, ejecutar suites completas, probar el candidato contra una restauración
o en puerto alternativo y conservar rollback inmutable.

### Despliegue backend recomendado

1. Backup restaurable + checksum.
2. Build de imagen con tag fechado e inmutable.
3. Inicio de candidato en puerto alternativo.
4. Health, auth, permisos y endpoints focales.
5. `migration:show` con manifiesto operativo revisado.
6. Migración transaccional.
7. Renombrar el contenedor anterior como rollback y arrancar el nuevo.
8. Confirmar health, logs, restart count y WebSocket.
9. Reactivar/verificar monitor.

### Despliegue frontend recomendado

1. Build desde fuente reconciliada.
2. Copiar a `frontend-dist.next-<fecha>`.
3. Verificar `index.html`, assets y MIME.
4. Renombrar atómicamente el directorio actual a rollback.
5. Mover el candidato a `frontend-dist`.
6. `nginx -t`, reload y smoke público.
7. Capturas escritorio/móvil de los flujos afectados.

### Rollback

- Aplicación: volver al contenedor y directorio frontend fechados.
- Migración aditiva compatible: normalmente mantener la columna/tabla y aplicar
  forward-fix; revertir solo tras confirmar que no contiene datos.
- Organización académica con datos: nunca ejecutar el rollback destructivo del
  núcleo; usar corrección hacia delante.
- Después del rollback: health, auth, WebSocket, logs, esquema y monitor.

## 19. Próximos pasos priorizados

### Inmediatos

1. Configurar el remoto correcto y crear una rama/commit de release con la
   fuente reconciliada, tras revisar el inventario completo.
2. Ejecutar las suites completas y una prueba contra base restaurada; los builds
   limpios de backend y frontend ya son correctos.
3. Sustituir el healthcheck legacy por comprobaciones de la arquitectura activa.
4. Reparar el backup diario y demostrar una restauración aislada.
5. Convertir el deploy frontend en intercambio atómico.

### Funcionales

1. Resolver las 18 incidencias legacy desde la interfaz auditada.
2. Archivar/cerrar 2025-2026 y 2024-2025 después de previsualizar impacto.
3. Alinear los ajustes globales de fechas con el curso 2026-2027.
4. Guardar colores administrativos reales para las asignaturas deseadas.
5. Extender horario visual a familia y Academia.

### Calidad

1. CI que compile desde checkout limpio y compare migraciones con el ledger.
2. E2E multirol para pasarela completa, transferencia, horario y expediente.
3. Pruebas de reinicio del host y recuperación del proxy.
4. Alertas por 5xx, backend inaccesible, timer de backup fallido y crecimiento
   anómalo de disco.
5. Registro de release reproducible con hashes de fuente y artefactos.

## 20. Archivos de referencia

### Organización académica

- `docs/academic-organization/README.md`
- `docs/academic-organization/arquitectura-y-contratos.md`
- `docs/academic-organization/integridad-y-flujos.md`
- `docs/academic-organization/migraciones-despliegue-rollback.md`
- `docs/academic-organization/pruebas-evidencias-riesgos.md`
- `backend/src/modules/academic-organization/`
- `frontend/src/pages/shared/AcademicOrganizationPage.tsx`
- `frontend/src/services/academicOrganizationService.ts`

### Identidad y seguridad

- `backend/src/modules/auth/`
- `backend/src/common/guards/jwt-auth.guard.ts`
- `backend/src/common/guards/roles.guard.ts`
- `backend/src/common/family-access/`
- `backend/src/common/teacher-access/`
- `frontend/src/store/authStore.ts`
- `frontend/src/services/apiClient.ts`

### Horarios y asignaturas

- `backend/src/modules/schedules/`
- `backend/src/modules/subjects/`
- `backend/src/modules/students/entities/schedule-session.entity.ts`
- `backend/src/modules/students/entities/subject.entity.ts`
- `frontend/src/components/schedule/PersonalWeeklySchedule.tsx`
- `frontend/src/pages/teacher/TeacherSchedulePage.tsx`
- `frontend/src/pages/student/StudentSchedulePage.tsx`
- `frontend/src/pages/family/FamilySchedulePage.tsx`
- `frontend/src/pages/admin/SubjectsPage.tsx`

### Producción

- `/etc/nginx/sites-enabled/mw-panel.conf`
- `/etc/systemd/system/mw-panel.service`
- `/etc/systemd/system/mw-panel-monitor.service`
- `/opt/mw-panel/monitor-mwpanel.sh`
- `/opt/mw-panel/health-check.sh`
- `/opt/mw-panel/backup.sh`
- `/opt/mw-panel/frontend-dist/`
- `/opt/mw-panel/backend/uploads/`

## 21. Criterio de terminado para cualquier cambio académico

Un cambio no está terminado hasta que:

- usa la fuente canónica;
- valida identidad, rol y relación en backend;
- es transaccional e idempotente cuando procede;
- conserva datos históricos;
- resiste concurrencia y reintentos;
- actualiza profesor, alumno, familia y administración según permisos;
- invalida caché/revalida vistas;
- genera auditoría y notificaciones solo tras éxito;
- tiene pruebas unitarias, integración, seguridad y navegador proporcionales al
  riesgo;
- funciona con teclado, móvil y textos largos;
- tiene migración reversible o estrategia explícita de forward-fix;
- queda desplegado desde fuente reproducible y con rollback identificado.

Una interfaz correcta que mezcla expedientes, pierde asistencia o expone datos
de otro menor es un fallo crítico aunque visualmente parezca terminada.

## 22. Release 2026-09-03: asistencia, tareas y actividades especiales

### Asistencia vinculada al grupo exacto

- `attendance_requests.classGroupId` es ahora la referencia canónica del grupo
  sobre el que se solicita y revisa una justificación.
- La autorización de revisión se decide por ese grupo y no por cursos, niveles
  o grupos que compartan curso académico.
- La familia debe elegir grupo cuando el alumno tiene varias pertenencias
  válidas en la fecha; el profesor solo recibe y resuelve solicitudes del grupo
  seleccionado.
- La pantalla del profesor invalida las solicitudes pendientes al cambiar de
  grupo o fecha para que una respuesta asíncrona antigua no active controles de
  otro grupo.
- Migración aplicada: `BindAttendanceRequestsToClassGroup1793040000000`.
  Backfill de producción: 307 de 335 solicitudes históricas quedaron vinculadas;
  28 permanecen sin grupo porque su correspondencia era ambigua. No se amplían
  permisos para resolverlas automáticamente.
- La migración se probó de forma aislada en secuencia subir/bajar/subir y conserva
  columna, índice y clave foránea correctamente.

### Tareas recurrentes y entregas

- Frecuencias operativas: diaria de lunes a viernes, semanal, quincenal y
  mensual.
- La recurrencia y la obligación de adjuntar archivos son decisiones
  independientes: una serie puede admitir entrega escrita sin fichero o exigir
  fichero en cada aparición.
- La interfaz explica explícitamente el modo seleccionado y cada ocurrencia
  hereda `requiresFile` sin modificarlo.
- Los adjuntos del profesor y las entregas del alumno usan Drive como destino
  preferente, pero si el proveedor no está configurado o falla conservan el
  fichero en `/app/uploads`, volumen persistente. El fallo externo no bloquea
  una tarea marcada como `requiresFile`.
- Se mantienen los endpoints y migraciones canónicos de series ya existentes;
  no se ha creado una segunda implementación.

### Organización académica: bolsa de alumnos

- El cajón de la bolsa usa nivel visual 1200 y las confirmaciones de impacto
  individual/conjunto nivel 1300.
- Antes de abrir el diálogo anidado se libera el foco del cajón. Esto evita que
  la confirmación aparezca detrás y elimina el conflicto de accesibilidad entre
  foco y `aria-hidden`.

### Secretaría: Apoyo y Danza/Baile

- Apoyo permite seleccionar varios días y horas de una vez, además de elegir
  grupo destino y decidir entre mover o añadir cuando ya existe una asignación.
- Apoyo y Danza disponen de una operación `assignments/replace` transaccional:
  valida matrícula, año, tipo de actividad, horarios permitidos y duplicados;
  después reemplaza todas las franjas y actualiza la pertenencia representativa
  en una sola transacción.
- Organización abre los tableros especializados de Apoyo y Danza en lugar del
  movimiento genérico. Así, un traslado realizado allí actualiza también la
  tabla especial y no deja dos fuentes desincronizadas.
- Inglés, Escuela Alternativa y actividades sin tabla de detalle continúan
  usando la relación canónica `enrollments.group_id`.

### Evidencia y despliegue

- MW Panel: 35 pruebas de asistencia, 21 de recurrencia y almacenamiento de
  tareas, 17 del modal de tareas y 12 de Organización Académica superadas;
  builds frontend y backend correctos.
- Secretaría: 8 pruebas backend de Apoyo/Danza/matrículas y 20 pruebas frontend
  superadas; builds frontend y backend correctos.
- Backup previo verificable:
  `/opt/backups/release-attendance-tasks-secretaria-20260903-202133`.
- Producción desplegada el 2026-09-03 y validada mediante health interno y
  público en MW Panel y Secretaría.
- Rollback de backend conservado en los contenedores
  `mw-panel-backend-prod-rollback-20260903-2037` y
  `mw-secretaria-api-rollback-20260903-2032`, además de las imágenes fechadas.
  Los frontend anteriores están en `frontend-dist.rollback-20260903-2034` y
  `frontend-dist.rollback-20260903-2033` dentro de sus repositorios (MW Panel y
  Secretaría, respectivamente).
- `docker-compose.prod.yml` carga el entorno completo desde `backend/.env`,
  conserva manuales y credenciales como montajes de solo lectura cuando procede
  y comprueba `/api/health/status`. Una definición parcial sin cifrado o correo
  provoca fallo de arranque. No guardar valores secretos en este archivo.
- Deuda conocida no causada por esta release: la configuración de ESLint de MW
  Panel referencia un preset de TypeScript ausente; Secretaría conserva alertas
  de dependencias que deben resolverse en una actualización separada y probada.

## 23. Release 2026-09-03: colores del horario y tablero horizontal de Apoyo

### Colores canónicos de asignatura en el horario semanal

- El horario semanal de Administración obtiene el color desde la asignatura
  canónica (`subjects.color`) y no desde un color local del bloque o de la
  sesión.
- Las consultas de asignaciones, grupos y sesiones exponen `subjectColor`; el
  frontend lo aplica de forma accesible al fondo, borde, asa de arrastre y
  controles de redimensionado. El texto sigue mostrando asignatura y grupo, por
  lo que el color no es el único canal de información.
- Si falta el dato durante una lectura antigua, la interfaz mantiene un color
  determinista de respaldo, pero lo identifica como no configurado.
- Migración aplicada: `BackfillSubjectScheduleColors1793050000000`. Solo completa
  valores nulos, conserva cualquier elección previa del administrador y registra
  sus propios cambios para que la reversión no borre colores ajenos.
- Resultado en producción: 100 asignaturas de 100 tienen color; no quedan colores
  nulos. Los cambios posteriores realizados por el administrador se replican en
  el mismo horario porque todos los perfiles leen el color de la asignatura.

### Secretaría: vista horizontal de Apoyo

- En Organización > Grupos y alumnos, Apoyo utiliza ahora una disposición
  horizontal coherente con Danza y Ballet: bolsa sin asignar fija, columnas de
  grupo desplazables horizontalmente y subcolumnas por día/franja.
- Se conservan las reglas propias de Apoyo: nivel, horas, precio, observaciones,
  selección de varias franjas y decisión explícita entre añadir o mover.
- Los encabezados de grupo pueden reordenarse y los movimientos continúan usando
  la operación transaccional canónica, evitando una segunda fuente de verdad.

### Evidencia, backup y despliegue

- Pruebas del horario: 15 de 15 superadas; pruebas de color de asignaturas: 2 de
  2; build frontend y backend de MW Panel correctos.
- Secretaría: 20 de 20 pruebas frontend y build correctos.
- La migración de color se probó en una base temporal en secuencia
  subir/bajar/subir, incluyendo la conservación de un color preexistente.
- Backup previo verificado:
  `/opt/backups/subject-colors-apoyo-horizontal-20260903-2056`.
- Backend activo: imagen `mw-panel-backend:subject-colors-20260903-2059`;
  rollback inmediato: `mw-panel-backend-prod-rollback-20260903-2100`.
- Frontend anteriores conservados en
  `/opt/mw-panel/frontend-dist.rollback-20260903-2101` y
  `/opt/mw-secretaria/frontend-dist.rollback-20260903-2101`.
- Tras el despliegue, ambos health checks públicos respondieron correctamente y
  los nuevos recursos JavaScript se sirvieron con MIME de JavaScript.

### Incidencia resuelta: credencial de Google Drive

- La causa de `invalid_grant: Invalid JWT Signature` era la clave anterior: su
  JSON y PEM eran legibles y el reloj del servidor era correcto, pero Google ya
  no aceptaba su firma.
- El 2026-09-03 se validó y activó una nueva clave de la misma cuenta de servicio.
  El archivo activo tiene permisos `600`, pertenece al UID/GID del usuario
  `nestjs` del contenedor y continúa montado en `/app/google-credentials.json`.
- Tras el reinicio, recursos, blog y lecciones conectaron a la unidad compartida
  `11. Plataforma (Recursos dicácticos compartidos)` sin nuevos errores de firma
  ni de acceso al archivo.
- Prueba real superada: obtención de token, lectura de la unidad, creación de un
  objeto temporal y eliminación inmediata del mismo.
- Respaldo protegido y verificable:
  `/opt/backups/google-drive-key-rotation-20260903-233339`. Contiene la clave
  anterior, una copia de la nueva, el fichero originalmente subido y sus sumas
  SHA-256. El directorio es `700` y los JSON son `600`.
- `backend/google-credentials.json` estaba versionado históricamente pese a que
  `.gitignore` ya lo excluía. Se retiró del índice conservando intacto el archivo
  operativo; la eliminación del repositorio queda preparada para el siguiente
  commit. La clave nueva no debe añadirse nunca al historial.
- La clave anterior puede eliminarse en Google Cloud cuando se confirme que ya
  no la utiliza otro servicio. Nunca guardar ni pegar los JSON en Git, logs,
  tickets o documentación.

## 24. Release 2026-09-03: navegación móvil y Test Yourself del profesor

### Menú inferior móvil del profesor

- El profesor dispone exclusivamente de cinco accesos: Home, Cuaderno,
  Asistencia, Horario y Mensajes. Se retiró Grupos de esta barra, pero continúa
  accesible desde la navegación general.
- En el rol profesor los nombres se muestran debajo de los iconos, con tamaño
  adaptable incluso por debajo de 360 px, indicadores de pendiente recolocados
  y áreas táctiles completas.
- El estilo visible de etiquetas se activa mediante un modificador exclusivo del
  profesor. Las barras inferiores de Familia, Estudiante y Administración no se
  modificaron.

### Test Yourself dentro del Cuaderno

- La herramienta existente `TestYourselfPage` vuelve a estar accesible como una
  pestaña del Cuaderno, inmediatamente después de Notas y antes de Trabajos. No
  se duplicaron APIs, datos ni lógica de calificación.
- La ruta heredada `/teacher/test-yourself` redirige a
  `/teacher/cuaderno?tab=test-yourself`, abriendo directamente la nueva pestaña.
- La carga es perezosa para no penalizar el acceso habitual al Cuaderno.

### Evidencia y despliegue

- 4 pruebas del componente de barra, 24 pruebas de configuración por roles y 4
  pruebas del Cuaderno superadas. Build de producción correcto.
- Backup previo:
  `/opt/backups/teacher-mobile-nav-test-yourself-20260903-234648`.
- Frontend anterior conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260903-235117`.
- Despliegue limitado al frontend; API y backend no se modificaron. Recurso
  principal servido con MIME JavaScript y health público correcto.

## 25. Release 2026-09-04: accesibilidad móvil de modales y overlays

- Se corrigió el selector de estudiantes específicos de Test Yourself: el aviso
  coloca su acción en una fila táctil completa y el selector doble apila las
  listas de disponibles/seleccionados en móvil, con flechas verticales y filas
  de al menos 44 px.
- Se añadió una salvaguarda responsive común para los overlays legacy. Los 284
  usos directos de modal, 57 drawers y 12 Transfer detectados quedan limitados
  al viewport móvil, con cuerpo desplazable, cabecera/pie accesibles, columnas
  de formulario apiladas, soporte de `safe-area` y protección para calendarios,
  selects, popovers, mensajes y notificaciones portales.
- La solución respeta `prefers-reduced-motion` y evita depender únicamente del
  ancho fijo definido por cada pantalla antigua.
- Verificación de fuente: HEAD local
  `ca51716f8546d931834c63e6bb403dfa532b24f3`; los 52 archivos versionados
  afectados por commits desde el 1 de septiembre siguen presentes. El
  repositorio no tiene remoto configurado, por lo que no se pudo contrastar
  contra un servidor Git externo. No se sustituyó el árbol actual por la copia
  antigua de producción y se conservaron los cambios sin commit más recientes.
- Pruebas: 3 comprobaciones específicas de contrato responsive y 17 pruebas del
  flujo de creación de trabajos/Test Yourself superadas. Build completo Vite
  correcto (7.917 módulos).
- Frontend anterior conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0004-mobile-overlays`.
- Despliegue limitado al frontend. Inicio, JavaScript, CSS y health público
  respondieron 200 con sus MIME correctos. Backend y base de datos no se
  modificaron.

## 26. Release 2026-09-04: espacios docentes, materiales y tareas vinculadas

### Auditoría y decisión de arquitectura

- `lesson_workspaces` y `lesson_folders` continúan siendo la organización
  privada del profesor por asignación docente. No se creó otro repositorio de
  archivos ni se duplicaron asignaturas, grupos o matrículas.
- `lesson_resources` es la fuente canónica de los materiales guardados en un
  espacio. Los archivos físicos se almacenan en la unidad compartida de Google
  Drive ya configurada; enlaces, documentos internos y artefactos TSX conservan
  su contenido tipado en esa entidad.
- `educational_resources` continúa siendo el catálogo educativo histórico. En
  el alumno ambas procedencias se presentan en pestañas diferenciadas para no
  mezclar modelos ni ocultar los materiales compartidos desde clase.
- La versión anterior anunciaba archivo, vídeo, enlace, presentación y TSX,
  pero la creación genérica solo persistía metadatos incompletos. También
  exponía visibilidades globales sin una selección real de destinatarios y no
  existía vínculo con las tareas. Esos tres vacíos quedan corregidos.

### Flujo operativo

1. El profesor abre el espacio de una asignación y organiza carpetas/lecciones.
2. Puede crear un documento interno, enlace web, vídeo de YouTube, archivo,
   PowerPoint/PDF o componente TSX. Los archivos admitidos se validan en el
   servidor y tienen un límite de 100 MB.
3. Cada material nace privado y después se aplica de forma transaccional una
   audiencia: solo el profesor, todo el grupo o alumnado concreto de la
   asignación. El servidor rechaza usuarios ajenos aunque se manipule la API.
4. Desde la tarjeta se puede previsualizar, editar metadatos, compartir,
   convertir en tarea o archivar. Archivar no borra el fichero, logs, tareas ni
   destinatarios históricos.
5. “Crear tarea” abre la pasarela habitual ya rellenada y guarda la relación
   real entre tarea y material. Al confirmar, la audiencia del material se
   amplía únicamente a los destinatarios elegidos; una tarea para todo el grupo
   lo comparte con todo el grupo.
6. El alumno abre el material desde la propia tarea o desde Recursos >
   Materiales de mis clases, donde puede buscar por nombre, asignatura, grupo o
   etiqueta.

### API, seguridad y datos

- Nuevas operaciones: `GET /lessons/workspaces/:id/students`,
  `GET /lessons/resources/:id/audience` y
  `PUT /lessons/resources/:id/audience`.
- La respuesta de recursos normaliza los campos legacy (`title/name`, carpeta,
  URLs, contenido, Drive y contexto académico) para que todos los visores
  consuman el mismo contrato.
- Los listados y aperturas validan creador, matrícula/asignación, vínculo
  familiar o destinatario explícito en backend. Los shares desactivados o
  caducados no conceden ni siquiera acceso al metadato.
- La operación legacy de compartir con un identificador arbitrario ahora
  exige que corresponda a un alumno de esa asignación.
- Los documentos internos se muestran saneados; TSX mantiene su validador y
  sandbox existentes. Los errores de Drive no crean registros vacíos y un fallo
  posterior a la subida elimina el fichero recién creado.
- Migración `LinkTasksToLessonResources1793060000000`: crea
  `task_lesson_resources` con clave primaria compuesta, índice inverso, borrado
  en cascada desde tarea y restricción desde material. La relación se carga en
  profesor, alumno y familia.
- La migración es aditiva. Se comprobó sobre una restauración aislada en ciclo
  subir/bajar/subir y dejó tres garantías de datos (PK y dos FK). Producción la
  registra como migración 113.

### UX móvil

- La barra inferior conserva los cinco destinos del profesor con nombre
  visible. Estudiante y familia muestran ahora también el texto bajo cada uno
  de sus iconos; los rótulos largos se redujeron a “Horario” para evitar
  colisiones en pantallas estrechas. No se alteraron sus destinos.

### Pruebas y reversión

- Builds de Nest y Vite correctos (7.919 módulos).
- 26 pruebas de lecciones, permisos, formatos, archivado y materiales de tarea,
  además de 45 pruebas de creación de trabajos y navegación móvil, superadas.
- Prueba de API con la asignación real de Conocimiento del Medio de 6.º:
  13 alumnos disponibles, creación privada, audiencia individual, acceso 200
  del destinatario, 403 de otro alumno y vínculo tarea-material consultable.
  Los artefactos de prueba se retiran al terminar.
- Prueba física de Drive superada con archivo de texto: subida 201, metadatos
  completos, archivado 204 y eliminación posterior del fichero remoto y del
  registro temporal. Un ejecutable simulado devuelve 400 con mensaje legible y
  no crea material.
- Backup previo verificable:
  `/opt/backups/lesson-workspaces-20260903-221752` (dump de base, frontend
  activo, migración y sumas SHA-256).
- La reversión de aplicación consiste en recuperar el contenedor y frontend
  fechados. La tabla aditiva puede mantenerse en un rollback; solo debe bajarse
  si está vacía y se ha comprobado que ninguna tarea conserva materiales.
- Backend activo: `mw-panel-backend:lesson-workspaces-20260904-0100`, saludable
  y sin reinicios. Rollback inmediato:
  `mw-panel-backend-prod-rollback-20260904-0102-upload`; también se conserva el
  anterior en `mw-panel-backend-prod-rollback-20260904-0050-lessons`.
- Frontend previo conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0102-lessons`.
- Health público, autenticación negativa, Socket.IO, recurso JavaScript/MIME y
  lectura autenticada del espacio real respondieron correctamente.

---

## 26. Release 2026-09-04: rúbricas organizadas por asignatura

- Se reutilizó la relación canónica existente
  `rubrics.subjectAssignmentId -> subject_assignments.id`; no fue necesaria una
  migración ni se creó una segunda fuente de verdad.
- La biblioteca de rúbricas muestra la asignatura en tabla y tarjetas, incorpora
  filtros por asignatura y conserva una categoría explícita «Sin asignatura»
  para clasificar gradualmente los registros legacy.
- El editor permite asociar o modificar la asignatura y explica que esa relación
  se utiliza después en actividades y Test Yourself.
- El menú docente incorpora «Mis rúbricas» dentro del Cuaderno, además de la
  entrada ya existente para las rúbricas compartidas.
- El selector de rúbrica de Test Yourself carga rúbricas propias y compartidas,
  incluye el filtro de asignatura y se abre prefiltrado con la materia principal
  elegida en el formulario.
- El backend devuelve la relación completa asignación/asignatura en listados de
  rúbricas y valida al editar que la asignación pertenezca al profesor
  propietario.
- La creación y edición de tareas valida en servidor que la rúbrica esté activa,
  sea propia o compartida y, cuando esté clasificada, corresponda a la misma
  materia que el Test Yourself. Las rúbricas legacy sin asignatura siguen
  admitidas para no romper evaluaciones existentes.
- Pruebas: 11 pruebas focales frontend y 10 backend superadas; builds completos
  de frontend y backend correctos.
- Backend publicado como
  `mw-panel-backend:rubric-subject-20260904-0020`; rollback inmediato:
  `mw-panel-backend-prod-rollback-20260904-0022-rubric-subject`.
- Frontend previo a la release conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0023-rubric-subject`; el
  candidato intermedio previo a extender el mismo filtro al panel de
  administración quedó en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0024-rubric-subject-pre-admin-filter`.
- Verificación pública: inicio, recursos JavaScript, health y Socket.IO 200;
  autenticación inválida y acceso anónimo a rúbricas 401, confirmando la
  protección esperada; backend saludable y sin reinicios.

---

## 27. Release 2026-09-04: búsqueda de asignaturas en Test Yourself

- Se corrigieron los selectores de «Asignaturas / Grupos» de los formularios de
  creación y edición. Antes filtraban `option.children` como si siempre fuera
  texto, pero Ant Design puede entregar un nodo React; al escribir se producía
  `toLowerCase is not a function` y el límite global desmontaba la pantalla.
- Cada opción dispone ahora de una etiqueta textual explícita y ambos
  selectores usan el filtro compartido `matchesSelectOptionLabel`, tolerante a
  valores ausentes o no textuales, mayúsculas y tildes.
- Se añadieron 3 pruebas de regresión en
  `frontend/src/utils/__tests__/selectSearch.test.ts`; todas pasan y el build
  completo de producción terminó correctamente.
- El 500 de `GET /api/tasks/exam-grades/tasks` no era consecuencia del
  buscador: el backend ya intentaba enlazar recursos de lecciones, pero faltaba
  en el esquema activo la tabla puente `task_lesson_resources`. Se reconcilió
  mediante la migración aditiva e idempotente
  `1793060000000-LinkTasksToLessonResources`; se verificaron tabla, índices,
  claves foráneas y registro en el ledger de migraciones. La llamada pública
  autenticada con rol profesor devuelve 200 tras la corrección.
- La CSP de nginx permite ahora exclusivamente
  `https://fonts.googleapis.com` en `style-src` y
  `https://fonts.gstatic.com` en `font-src`, coherente con las tipografías que
  el propio frontend importa. La configuración superó `nginx -t`.
- El error `content_script.js / UsernameElementUniqueID` pertenece a una
  extensión del navegador: ese script no existe en los bundles ni en el código
  servido por MW Panel.
- Frontend publicado con entrada `index-C8oUZ_Q7.js`; frontend anterior
  conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0036-test-yourself-search`.
- Verificación pública: inicio y chunk de Test Yourself 200 con MIME correcto,
  CSP actualizada, filtro corregido presente en el bundle y endpoint de tareas
  200. No se perdieron ni modificaron tareas existentes.

---

## 28. Release 2026-09-04: biblioteca visual y visor multimedia propio

- Se rediseñó `Lecciones y recursos` como biblioteca académica para profesor y
  alumno: portada editorial, estanterías por asignatura, lecciones en cuadrícula,
  tarjetas de material y estados responsive coherentes con el diseño global.
- `lessonLibraryVisuals.tsx` centraliza la identidad visual. Clasifica todas las
  asignaturas existentes en familias (ciencias, entorno, matemáticas, lengua,
  idiomas, humanidades, tecnología, música, arte, educación física, valores,
  economía y bienestar) y aplica un fallback estable a futuras asignaturas.
  Las ilustraciones son vectoriales/CSS, ligeras y escalables; no dependen de
  imágenes raster externas ni añaden solicitudes de red.
- Los recursos se distinguen por su formato real y MIME: vídeo, audio, PDF,
  imagen, Word, hoja de cálculo, presentación, texto, enlace, YouTube y TSX.
- El alumno entra por defecto en «Biblioteca de mis clases», con estanterías por
  asignatura, búsqueda y filtros «Ver y escuchar», «Leer» y «Practicar». Se
  conserva aparte el catálogo histórico de recursos asignados.
- Vídeo y audio internos utilizan reproductores HTML5 de Mundo World; PDF e
  imágenes se muestran también dentro del visor propio. Drive continúa siendo
  el almacenamiento, pero el navegador recibe el contenido mediante streaming
  del backend con soporte `Range`.
- La reproducción no expone credenciales ni acepta acceso anónimo directo. Un
  endpoint autenticado emite una URL firmada, limitada al recurso y al usuario,
  con diez minutos de vigencia. El endpoint público de bytes valida firma,
  caducidad y permiso académico antes de consultar Drive; las solicitudes Range
  no multiplican el contador de vistas.
- Los ficheros nuevos ya no reciben el permiso heredado `anyone/reader` de
  Google Drive. Se conservan privados en el espacio del centro y los formatos
  no previsualizables en el navegador se descargan mediante la misma URL
  firmada, en lugar de abrir un enlace público de Drive.
- Nuevas rutas: `GET /lessons/resources/:id/playback-url` y
  `GET /lessons/media/:id?token=...`. La descarga usa el mismo canal firmado con
  `download=1`.
- Pruebas: build completo de Nest y Vite (7.921 módulos), 14 pruebas backend de
  token/formatos y 16 pruebas frontend de materias/formatos superadas. Prueba
  física: WAV temporal subido a Drive, URL 200, streaming parcial 206 con
  `audio/wav`; archivo remoto y fila temporal eliminados al finalizar. Una URL
  sin firma devuelve 401.
- La prueba de creación de una actividad TSX descubrió y corrigió una
  divergencia histórica: la entidad usaba `simple-array`, mientras la columna
  real `tsx_dependencies` es `text[]`. Ahora ambas capas utilizan un array
  PostgreSQL y los artefactos sin dependencias se guardan y ejecutan en sandbox.
- Se dejaron intencionadamente 12 recursos privados, con prefijo `Muestra ·`,
  dentro de `Tema 1` de Conocimiento del Medio Natural, Social y Cultural de
  6.º de Primaria: vídeo MP4, audio MP3, PDF, imagen PNG, DOCX, XLSX, PPTX,
  texto, YouTube, web, documento interno y TSX interactivo. Los ocho archivos
  físicos se comprobaron tras retirar sus ocho permisos públicos de Drive;
  vídeo y audio responden 206 a Range y todos los demás conservan su MIME.
- Producción: backend `mw-panel-backend:lesson-library-20260904-0134`, saludable
  y sin reinicios. Rollback inmediato:
  `mw-panel-backend-prod-rollback-20260904-0134-before-private-drive`. Frontend
  previo inmediato:
  `/opt/mw-panel/frontend-dist.rollback-20260904-0134-private-drive`; se conserva
  además el backup anterior a la biblioteca en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0120-library`.

---

## 29. Release 2026-09-04: edición, cabeceras y TSX real en Biblioteca docente

- La sección y sus entradas de administración/profesor se denominan de forma
  uniforme **Biblioteca docente**. La portada conserva ese mismo nombre.
- La vista inicial filtra por el curso académico marcado como actual mediante
  `/academic-years/current` (comprobado en producción con `2026-2027`). El
  selector mantiene «Todos los cursos académicos» y los cursos históricos como
  opciones manuales.
- Se corrigió el fallo `Cannot read properties of null (reading 'normalize')`:
  la clasificación visual admite ahora MIME y nombres de archivo nulos en
  recursos que no son ficheros. Hay pruebas explícitas para esos datos legacy.
- «Editar biblioteca» permite cambiar nombre, descripción y asignación
  académica. El cambio de asignación se ejecuta en transacción, comprueba la
  propiedad/permisos y retira audiencias antiguas para no compartir un material
  con el grupo equivocado. Se corrigió el bloqueo SQL para evitar `FOR UPDATE`
  sobre el lado nullable de un `LEFT JOIN`.
- Las bibliotecas admiten cabecera propia privada. El modal indica formato
  recomendado `1600 × 640 px` (relación 5:2), mínimo `800 × 320`, JPG/PNG/WebP
  y máximo 8 MB; muestra previsualizaciones de escritorio, tableta y móvil. El
  servidor valida el archivo real, corrige orientación, recorta por el centro y
  normaliza a WebP 1600×640. Si se elimina, vuelve a la ilustración automática.
- Las cabeceras se guardan en Drive sin URL pública y se sirven por una ruta
  autenticada con comprobación académica. Migración aplicada:
  `1793073600000-AddLessonWorkspaceHeader`. Copia previa:
  `/opt/backups/lesson-library-header-20260904-0217`.
- Se corrigió en producción la importación CommonJS de Sharp que hacía que una
  imagen válida pareciera inválida. Prueba física reversible: POST 201, lectura
  privada 200, WebP 1600×640, DELETE 200 y retorno al fallback 404. La biblioteca
  real se dejó sin cabecera de prueba al finalizar.
- La CSP permite `blob:` exclusivamente en `img-src` para la previsualización
  local y permite marcos de `youtube-nocookie.com`/`youtube.com`. El vídeo de
  muestra de YouTube responde 200 y ya no queda bloqueado por la política del
  propio sitio.
- Los recursos TSX ya no muestran una simulación: se transpilan con Sucrase y
  se ejecutan en un iframe aislado, sin mismo origen, red, cookies, API de la
  plataforma ni almacenamiento. Solo se admiten React y APIs locales; una
  dependencia externa produce un error accionable. El visor comunica errores
  reales, permite reiniciar e imprimir.
- El validador backend TSX dejó de usar un compilador `noLib` que marcaba como
  errores falsos `Math`, `Array.map` y `Array.find`; conserva las validaciones
  sintácticas y de seguridad. Se añadieron pruebas de TSX válido y sintaxis
  rota.
- Se añadió el ejemplo fuente
  `examples/tsx/laboratorio-cuerpos-geometricos.tsx` y se dejó como recurso
  privado «Laboratorio de cuerpos geométricos» en `Tema 1`. Incluye ocho
  cuerpos, giro mediante arrastre, vista espacial, desarrollo plano imprimible
  y adaptación móvil. La prueba frontend compila el archivo completo usado en
  producción.
- `Tema 1` contiene ahora 13 muestras activas; todas siguen en modo `PRIVATE`.
- El borrado de biblioteca, lección o material está protegido por confirmación.
  Es un retiro lógico: desactiva contenido y comparticiones, conserva
  referencias históricas y permite volver a crear vacía la biblioteca de la
  misma asignación. El listado principal pide únicamente elementos activos.
- Migraciones de este bloque verificadas en el ledger:
  `1793070000000-AddLessonWorkspaceMetadata`,
  `1793073600000-AddLessonWorkspaceHeader` y
  `1793100000000-CreateHistoricalLessonWorkspaces`.
- Pruebas finales: 22 frontend (incluido el TSX geométrico), 5 backend de
  edición/borrado/TSX, builds completos de Vite y Nest y pruebas API reales
  satisfactorias. Edición no destructiva del espacio real devuelve 200.
- Backend activo:
  `mw-panel-backend:lesson-library-complete-20260904-0234`, saludable y sin
  reinicios. Rollback inmediato:
  `mw-panel-backend-prod-rollback-20260904-0241-before-complete-lessons`.
- Frontend previo conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-0242-before-library-current-year`.
  Bundle activo de la pantalla: `LessonsMainPage-CqOWMyp5.js`.

---

## 30. Release 2026-09-04: usuarios activos, tutorías y curso vigente

- Los listados académicos y de comunicación filtran usuarios inactivos en el
  servidor; estudiantes, docentes y familias desactivados no deben reaparecer
  por una variante de interfaz o por acceso directo a la API.
- La gestión de tutoría deja de ser una estructura paralela: administración
  redirige desde `/admin/tutoring` a grupos de clase y las comunicaciones
  consultan los grupos canónicos del curso. El rollover ya no clona grupos
  legacy de tutoría.
- La distinción funcional queda así: el tutor puede registrar/modificar la
  asistencia de su grupo tutorizado; en otros grupos que imparte consulta el
  estado y su justificación dentro del ámbito autorizado.
- Los paneles académicos priorizan el curso actual y conservan los anteriores
  para consulta explícita. Archivar/cerrar un año evita mezclarlo en vistas
  operativas sin eliminar su expediente.
- La tarjeta vacía de reuniones familiares ya no reserva una altura fija y el
  contador de próximos eventos admite el contrato real `startDate` del
  calendario, además del formato legacy `date`.

## 31. Release 2026-09-04: cuestionarios autocorregibles en Biblioteca docente

- Se añadieron cuestionarios vinculados a cualquier material de Biblioteca
  docente, no solo vídeos. Tipos soportados: respuesta única, respuesta
  múltiple, verdadero/falso, completar huecos, relacionar, ordenar y señalar
  una zona de una imagen.
- El profesor configura preguntas, soluciones, puntuación y tolerancia de
  mayúsculas/tildes. Puede publicar el cuestionario como tarea de un solo
  intento y consultar resultados; el alumno recibe un aviso inequívoco antes
  de comenzar y no puede modificar el envío final.
- El inicio, envío y corrección se validan en el servidor. Las soluciones no se
  entregan al cliente antes del envío. Una restricción parcial impide más de un
  intento por cuestionario, tarea y alumno.
- El envío utiliza transacción y bloqueo pesimista: guarda intento, respuestas,
  nota y `TaskSubmission` como una sola operación. La ruta genérica de entrega
  se rechaza para tareas vinculadas a cuestionarios, evitando saltarse el
  flujo.
- La calificación se incorpora automáticamente a la columna/categoría
  **Cuestionarios autocorregibles** del cuaderno, creada de forma idempotente
  con bloqueo asesor para evitar duplicados concurrentes.
- Para materiales multimedia se registra tiempo transcurrido y telemetría
  pedagógica (reproducción, pausas, saltos, pérdida de foco y velocidad). Los
  indicadores se muestran como contexto para revisión, nunca como prueba
  automática de fraude.
- Migración aplicada y reversible:
  `1793120000000-CreateLessonResourceQuizzes`. Se probó `up`, `down` y `up` en
  una base temporal antes de producción.
- Backup anterior a la migración:
  `/opt/backups/mw-panel/20260904-quizzes-dashboard-predeploy/mwpanel.dump`,
  SHA-256
  `06463a8731cc32fe28fb6c537ba76c9b7d1c0f400ccde33f514f511edbeee4f7`.
- Backend activo: `mw-panel-backend:quizzes-dashboard-final-20260904-0340`;
  rollback inmediato:
  `mw-panel-backend-prod-rollback-20260904-0340-before-quizzes`.

## 32. Release 2026-09-04: dashboard diario del profesor

- **Carga del día** usa reglas centralizadas y configurables en
  `dailyLoadRules.ts`: clases de hoy, pruebas por corregir y tareas del personal
  generan los estados tranquilo, medio e intenso. La interfaz explica solo su
  utilidad: «Resume la carga de tu jornada según tus clases y tareas
  pendientes»; no expone detalles técnicos irrelevantes.
- Debajo del saludo aparece una frase determinista con clases, asistencias
  pendientes, correcciones y próxima actividad; si no hay pendientes se reduce
  a «todo al día».
- **Hoy en el colegio** solo aparece si existe un evento relevante del día y
  muestra uno según prioridad estable. Lee el calendario real, limita el texto
  a dos líneas y no compite con alertas críticas.
- Los datos se revalidan al volver a la ventana, al recibir revisiones
  académicas y tras mutaciones de tareas; se mantiene además un refresco de 30
  segundos.
- El saludo principal conserva una sola línea en móvil: calcula un tamaño
  específico según el ancho y la longitud del nombre. En tableta/escritorio no
  altera la tipografía habitual.

## 33. Release 2026-09-04: calendario responsive y seguro al tacto

- Seleccionar un día o un mes nunca inicia la creación. Solo actualiza la fecha
  elegida y su agenda. La creación se abre exclusivamente desde el botón
  etiquetado **Crear evento** o **Crear recordatorio**.
- Se eliminaron el botón flotante que se superponía a la navegación móvil, los
  accesos duplicados de «Evento rápido», el indicador `+` interno de cada
  celda y el tooltip heredado «Clic para crear evento».
- Móvil usa un mes compacto con controles táctiles de 44 px y la agenda del
  día debajo. Los puntos del mes son informativos; los eventos se abren desde
  la lista accesible, evitando microobjetivos táctiles y aperturas durante el
  desplazamiento.
- Tableta y escritorio conservan la cuadrícula amplia. Los eventos usan color,
  icono, texto y hora; el color no es el único canal. Hay foco visible,
  `touch-action` adecuado y respeto por `prefers-reduced-motion`.
- Los formularios y el selector de estudiantes pasan a una columna en móvil;
  las dos listas del selector se apilan y el detalle lateral ocupa todo el
  ancho disponible.
- Administración muestra primero el calendario y después estadísticas y
  plantillas. Se retiraron dos tarjetas de distribución que solo mostraban
  textos de relleno y no datos reales.
- Auditoría real tras el despliegue: profesor, alumno, familia y administración
  en 1440×1000, 820×1180 y 390×844. Las 12 combinaciones devolvieron HTTP 200,
  sin errores de consola/servidor, sin desbordamiento horizontal, sin apertura
  del creador al tocar un día y sin botones flotantes de creación.
- Evidencia visual y JSON:
  `/opt/mw-panel/evidence/2026-09-04-calendar-redesign` y comprobación móvil
  final en `/opt/mw-panel/evidence/2026-09-04-calendar-final-mobile`.
- Frontend activo: entrada `assets/index-B-vh4EuM.js`, calendario
  `assets/calendar-modern-mmcXFduW.css`. Rollback anterior al rediseño:
  `/opt/mw-panel/frontend-dist.rollback-20260904-0350-before-calendar-redesign`.

## 34. Verificación final y checkpoint del 4 de septiembre

- TypeScript backend sin errores; 32 pruebas focales backend superadas
  (cuestionarios, acceso docente y rollover académico).
- Build Vite completo correcto; 6 pruebas frontend focales superadas, incluida
  la interacción del calendario y el ajuste de saludo móvil.
- Producción: health, cursos disponibles, calendario y listado de cuestionarios
  del propietario responden 200. El contenedor backend permanece saludable.
- Checkpoint local verificable creado en
  `/opt/backups/mw-panel/20260904-final-handoff`, con fuente sin secretos,
  frontend servido, parche Git, inventario y hashes SHA-256. Consultar su
  `README.md` y `SHA256SUMS`; ambos archivos comprimidos superaron la prueba de
  integridad y contienen esta documentación, la migración de cuestionarios y
  las pruebas nuevas.
- En ese momento no existía remoto configurado. La situación descubierta
  después y la estrategia segura de publicación quedan actualizadas en la
  sección 36; no confundir el checkpoint local con una publicación remota.

## 35. Release 2026-09-04: cierre académico, actas y evaluación oficial

### Garantías implantadas

- La migración
  `1793130000000-HardenOfficialAcademicWorkflows` está aplicada en producción.
  Añade responsable, instante y motivo de cierre y protege mediante triggers
  los cursos cerrados, actas de evaluación cerradas, documentos finalizados o
  entregados y procedimientos administrativos cerrados.
- El cierre definitivo de curso solo admite un año que ya no sea el actual,
  exige motivo y administrador responsable, y comprueba que el constructor de
  expedientes ha cubierto a todo el alumnado del año. La operación finaliza los
  registros anuales y cierra el curso en una transacción.
- La interfaz distingue **Archivado temporal** de **Cerrado**. Un curso cerrado
  no ofrece reactivación ordinaria.
- Antes de pasar una sesión de evaluación a firma, el servidor deriva el equipo
  evaluador del tutor, las asignaciones de materia y las asignaciones docentes
  vigentes. No permite omitir a un evaluador requerido. El cierre exige la
  firma de todos los asistentes requeridos, valida las huellas, exige visto
  bueno de dirección y motivo de cierre.
- El acta cerrada puede descargarse como PDF autenticado desde
  `GET /api/evaluation-sessions/:id/signed-minutes.pdf`; los informes viven en
  el volumen persistente `/app/reports`.
- Los procedimientos de reclamación, rectificación, apoyo y traslado requieren
  notificación antes del cierre y conservan responsable, motivo, instante y
  contenido inmutable.
- Los documentos académicos se diferencian por finalidad. El informe de
  traslado exige destino y fecha. Un acta de evaluación no puede crearse como
  documento individual: debe proceder de la sesión colegiada del grupo.
- Esta capa es una base técnica robusta, no una declaración de homologación
  administrativa. Quedan como fase independiente la validación de plantillas
  oficiales por etapa/territorio, la firma electrónica cualificada cuando
  proceda, la custodia reglamentaria y la interoperabilidad con destino.

### Saneamiento de cursos y migración legacy

- Las 18 pertenencias legacy se resolvieron mediante el flujo transaccional de
  previsualización y confirmación; quedan 0 incidencias abiertas.
- Se conservaron 121 pertenencias históricas con su `sourceRecordId`. Una
  cuenta inactiva se mantuvo inactiva; la reparación no reactivó usuarios.
- Los grupos reconstruidos de Violín 5 y 6 quedaron finalizados con vigencia
  01-07-2025 a 30-06-2026.
- 2025-2026 se construyó con 41/41 expedientes y quedó cerrado. 2024-2025 se
  cerró con 0/0. 2026-2027 continúa como único curso actual.
- Una prueba adversarial directa contra PostgreSQL intentó cambiar un curso
  cerrado: el trigger rechazó la escritura y el registro permaneció intacto.

### Estadísticas y calificaciones

- El dashboard y el perfil de administración usan el mismo servicio real: solo
  usuarios activos, grupos y asignaturas del curso actual, evaluaciones
  pendientes reales y media solo cuando existen alumnos calificados.
- Verificación de producción: 71 alumnos activos, 8 profesores activos, 7
  grupos, 2 asignaturas, 0 evaluaciones pendientes y media `null` por no haber
  alumnado calificado en 2026-2027. El endpoint de calificaciones devuelve 45
  pertenencias de alumnado en esos 7 grupos y 0 calificados.
- El panel de calificaciones agrega tareas, actividades, Test Yourself,
  evaluación competencial, criterios, saberes, rúbricas y el resumen del
  cuaderno. La pantalla administrativa ahora permite elegir curso académico:
  cada consulta pasa `academicYearId` hasta las fuentes de evidencias para no
  mezclar años.
- Comprobación histórica: 2025-2026 devuelve 6 grupos, 54 pertenencias, 26
  alumnos con nota y media interna 68,3837/100; 2026-2027 permanece separado.
- La pantalla de estadísticas de Secretaría también consulta datos reales del
  curso activo (`secretaria/stats/overview`). Por privacidad está excluida del
  menú de un usuario que solo sea docente.

### Operación y verificación

- Backend activo: `mw-panel-backend:academic-final-20260904-0940`, saludable y
  con 0 reinicios. Rollback inmediato conservado:
  `mw-panel-backend-prod-rollback-20260904-0940`.
- Frontend activo: `/opt/mw-panel/frontend-dist`, entrada
  `assets/index-BxMnZMyw.js`. Rollback inmediato:
  `/opt/mw-panel/frontend-dist.rollback-20260904-0951-before-frontend-clean`.
- Batería backend completa: 296 suites y 1746 pruebas superadas; 1 suite/3
  pruebas omitidas de forma explícita. Además, compilaciones Nest y Vite
  correctas y verificación API real del curso actual e histórico.
- Se eliminaron 58 trazas `console.log/debug/info` de controladores temporales y
  TypeQuest. La política de seguridad que impide esas trazas en runtime pasa.
- Batería frontend completa: 114 archivos y 462 pruebas superadas. Durante la
  verificación se retiraron las trazas de depuración que exponían estados de
  alumnos/tareas, se preservó la nota cero, se actualizó el acceso contextual
  del horario a Biblioteca docente y se eliminó el color semántico morado
  residual.
- El backup diario activo conserva dump PostgreSQL validado, hash y paquete de
  ficheros; retención: 14 copias diarias de base y 2 paquetes semanales. El
  marcador legible por el backend tiene modo 0644. El monitor diario de disco
  terminó al 59 %, con 61 GiB libres, y los chequeos de nginx, contenedores y
  API correctos.

## 36. GitHub y reconciliación pendiente de publicación

- La cuenta GitHub `Digmusic88` está autenticada y tiene acceso a
  `Digmusic88/MWPANEL-4.0`.
- La rama remota `main` apunta a `794e8ae`; el checkout productivo local a
  `ca51716`. No existe ancestro común entre ambos historiales.
- La disposición remota es Secretaría en raíz y MW Panel en `MWPANEL/`; la
  disposición local separa `/opt/mw-secretaria` y `/opt/mw-panel`.
- Por seguridad no se hizo `push --force`, no se fusionaron historiales no
  relacionados y no se subió el árbol `/opt`. Se construyó una rama de
  reconciliación basada directamente en la `main` remota, superponiendo
  Secretaría en la raíz y MW Panel bajo `MWPANEL/`.
- La rama publicada es `codex/production-reconciled-20260904`. Antes de subirla
  se excluyeron configuración runtime, credenciales, datos, uploads, copias,
  builds, rollbacks, evidencias y diagnósticos; además se comprobó que ninguno
  de los secretos activos de producción aparecía en el árbol candidato.
- Revisión abierta como borrador:
  `https://github.com/Digmusic88/MWPANEL-4.0/pull/29`.
- Release creado como borrador y prerelease para checkpoint, no como versión
  final aprobada:
  `https://github.com/Digmusic88/MWPANEL-4.0/releases/tag/untagged-7d232bdacd198caed1e8`.
- No fusionar el PR ni publicar definitivamente la release sin revisar el diff
  amplio de reconciliación. La rama es recuperable y revisable; `main` no fue
  modificada.

---

## 37. Release 2026-09-04: reproducción de YouTube en modo aula

- Los vídeos de YouTube de Biblioteca docente utilizan el dominio de privacidad
  mejorada `youtube-nocookie.com` y los parámetros oficiales disponibles para
  reducir distracciones: sin pantalla completa, sin atajos de teclado, sin
  anotaciones, reproducción integrada y relacionados limitados al canal.
- Se retiraron del permiso del iframe Picture-in-Picture y acceso al
  portapapeles; se mantiene `strict-origin-when-cross-origin` para identificar
  correctamente el cliente incrustado.
- No se ocultan mediante capas el título, la marca ni los enlaces nativos de
  YouTube. YouTube ya no soporta `showinfo`/`modestbranding` para ese fin y sus
  políticas prohíben ocultar o bloquear elementos del reproductor.
- El formulario docente lo explica de forma visible. Para actividades cerradas
  o evaluables se debe elegir `Archivo` y subir un vídeo propio o autorizado;
  ese flujo usa el reproductor privado de Mundo World y no expone una salida a
  YouTube.
- `youtubeClassroom.ts` centraliza la URL y dispone de una prueba de regresión
  sobre los parámetros admitidos. Pasan las 23 pruebas focales de Biblioteca
  docente y el build completo de Vite.
- Frontend anterior conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-1005-before-youtube-classroom`.
  Bundles activos: `LessonsMainPage-Cchiu9Uu.js` y
  `LessonsResourceViewer-BcAz0sXy.js`.

## 38. Release 2026-09-04: clases y carga lectiva de tarde

- `Mis clases` dispone de un bloque independiente `Mis clases de tarde`. Sus
  datos proceden del horario real de Academia en Secretaría y muestran grupo,
  programa o servicio, alumnado cuando está disponible, aula, días, horas y
  carga semanal.
- La carga semanal del panel principal del profesor suma ahora las sesiones
  académicas de MW Panel y las franjas de Academia. La duración se calcula con
  los intervalos reales, por lo que admite sesiones de 30, 45, 60 minutos o
  cualquier otra duración válida; no usa el número de grupos como aproximación.
- Las franjas se deduplican por identificador antes de sumarlas. Si Secretaría
  no está temporalmente disponible, el panel conserva el recuento académico y
  no inventa ni reutiliza datos de tarde antiguos.
- Comprobación con el horario vigente de Diego León León: 190 minutos de mañana
  y 240 minutos de tarde, total 430 minutos (7 h 10 min) por semana.
- Pruebas focales: 3/3 superadas. Build Vite correcto. Frontend anterior
  conservado en
  `/opt/mw-panel/frontend-dist.rollback-20260904-1018-afternoon-classes`.
  Entrada activa: `assets/index-C4r_3eiM.js`.
- `/teacher/schedule` utiliza el mismo cálculo combinado. Sus cuatro tarjetas
  incluyen la tarde: total de sesiones, materias y grupos, días con clase y
  carga semanal. Cada tarjeta muestra el desglose mañana/tarde para evitar que
  el total resulte ambiguo. La utilidad compartida deduplica sesiones antes de
  contar y sumar.

## 39. Release 2026-09-04: búsqueda histórica de mensajes

- El buscador principal de conversaciones ya no filtra solo los 50 mensajes
  presentes en memoria. Envía el término al backend y la base de datos busca
  primero sobre todo el histórico autorizado; la paginación se aplica después.
- La búsqueda cubre asunto, contenido, emisor, destinatario, grupo y alumno
  relacionado. Abrir un resultado carga después el hilo completo con su propia
  paginación.
- Se mantienen las restricciones de profesor, familia, alumno y administración,
  además de las eliminaciones individuales: buscar no amplía el ámbito de
  lectura del usuario.
- El término se normaliza y limita a 120 caracteres. Las peticiones sucesivas
  están protegidas frente a respuestas fuera de orden y el campo utiliza una
  espera breve de 350 ms para no consultar por cada pulsación.
- Pruebas backend específicas: 2/2 superadas; compilaciones Nest y Vite
  correctas. Backend activo:
  `mw-panel-backend:message-search-20260904-1040`, saludable y sin reinicios.
  Rollbacks:
  `mw-panel-backend-prod-rollback-20260904-1040-before-message-search` y
  `/opt/mw-panel/frontend-dist.rollback-20260904-1156-global-message-search`.

## 40. Release 2026-09-04: archivo histórico de Biblioteca docente

- La migración del catálogo antiguo estaba completa y no se repitió: producción
  conserva 137 recursos mediante `legacy_resource_id`, distribuidos en 18
  bibliotecas y 32 lecciones del curso 2025-2026. Los ficheros de Drive se
  referencian sin duplicarlos y los recursos inactivos siguen conservados como
  históricos, aunque no se muestran en la vista activa.
- La causa de la biblioteca vacía era una segunda comprobación de acceso en
  `LessonsService.getAccessibleWorkspaceIds`. La consulta cargaba únicamente
  `id` y `subjectAssignmentId`; al no cargar `ownerUserId`, todas las
  bibliotecas históricas —que por diseño ya no tienen asignación docente
  activa— perdían su vínculo de autorización antes de listar las carpetas.
- La comprobación carga ahora el propietario histórico y mantiene el aislamiento
  por usuario. Un profesor ve sus propios archivos; el cambio no concede acceso
  a archivos históricos de otros docentes.
- El frontend deriva las estadísticas desde las carpetas y recursos que el API
  ya entrega con `includeStats=true`. Esto corrige el contador engañoso de
  `0 lecciones` causado por los getters no enumerables de TypeORM.
- Verificación real con el profesor propietario de la mayor parte del catálogo:
  9 bibliotecas históricas visibles. En el archivo de Conocimiento del Medio se
  abren 5 lecciones y la primera (`CCNN - Unidad 1 - La nutrición`) devuelve 13
  materiales activos. En total permanecen asociados 127 recursos históricos a
  ese usuario.
- Pruebas añadidas: permiso de propietario para bibliotecas históricas y
  normalización de curso/asignatura/contadores. Backend: 3/3; frontend: 1/1.
  Compilaciones Nest y Vite correctas.
- Backend activo: `mw-panel-backend:historical-lessons-20260904-1`, saludable y
  con 0 reinicios. Rollback:
  `mw-panel-backend-rollback-20260904-lessonarchive`.
- Frontend activo: entrada `assets/index-SW7Fk8_F.js`, Biblioteca docente
  `assets/LessonsMainPage-Da2PSSqy.js`. Rollback:
  `/opt/mw-panel/frontend-dist.rollback-20260904-historical-lessons`.

## 41. Hotfix 2026-09-04: búsqueda global de conversaciones

- La primera publicación de la búsqueda histórica generaba un 500 únicamente
  al introducir un término. TypeORM creó alias camelCase entre comillas
  (`"senderProfile"`, `"recipientProfile"`, `"targetGroup"` y
  `"studentProfile"`), pero la condición SQL escrita manualmente los usaba sin
  comillas. PostgreSQL los convertía a minúsculas y devolvía
  `missing FROM-clause entry for table senderprofile`.
- Todos los alias de búsqueda están ahora citados de forma coherente tanto en
  la bandeja general como en los modos `direct` y `supervision` de
  administración. No cambió la matriz de acceso ni el filtrado por rol.
- Verificación real en producción con el término `adriana`: profesor 200 con 13
  resultados autorizados; administración directa 200 con 182 resultados
  paginados; supervisión 200 con 57 resultados paginados.
- Las 2 pruebas focales de búsqueda y la compilación Nest pasan. La prueba
  comprueba explícitamente la sintaxis de alias para evitar la regresión.
- Backend activo: `mw-panel-backend:message-search-alias-20260904-1`, saludable
  y con 0 reinicios. Rollback:
  `mw-panel-backend-rollback-20260904-searchalias`.
- El aviso CSP sobre un script `blob:` procede de la extensión MozBar
  (`content.js`/`toolbar.js`) y no del bundle de MW Panel. La política de la
  plataforma lo bloquea correctamente; no se relajó CSP para acomodar código
  inyectado por extensiones.

## 42. Ajuste visual 2026-09-04: contraste del día actual

- El número del día actual del calendario académico se fuerza a blanco sobre el
  círculo terracota `--calendar-today`. La regla usa prioridad explícita porque
  Ant Design aplicaba después el verde del estado seleccionado y reducía mucho
  el contraste.
- El ajuste es compartido por la página completa y los widgets de calendario,
  incluidos sus tamaños móvil y de escritorio. No modifica días seleccionados,
  eventos ni interacción táctil.
- Prueba de interacción del calendario y build Vite correctos. Frontend activo:
  `assets/index-DTpBX44k.js`; estilos activos:
  `assets/calendar-modern-JsXe2sf0.css`. Rollback:
  `/opt/mw-panel/frontend-dist.rollback-20260904-calendar-today-contrast`.

---

### Mantenimiento de este handoff

Actualizar este documento después de cada release que cambie arquitectura,
fuente de verdad, migraciones, despliegue, permisos o riesgos. Sustituir estados
observados por fecha; no borrar decisiones históricas sin explicar por qué han
cambiado. Nunca añadir secretos ni datos personales.
