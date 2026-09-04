# Manual de Administración

## 1. Acceso y alcance

En MW Panel, abrir **Académico → Organización Académica** o navegar a
`/admin/academic-organization`. El selector superior determina el curso de
trabajo. Al cambiarlo, la pantalla vacía primero los datos anteriores y carga
el nuevo alcance para evitar mezclar cursos.

La funcionalidad está operativa en producción desde el **2026-09-01**. El curso
2026-2027 es el único curso actual. Su rollover creó una estructura de borrador
segura (`ready = true`, `safeDraft = true`) sin alumnos, pertenencias, sesiones
ni capacidades habilitadas; Administración debe revisar y activar cada grupo y
autorización según el proceso ordinario, no de forma masiva por SQL. Los
servicios y el monitor quedaron activos y saludables tras el smoke por roles e
IDOR.

El E2E Cypress real contra la plataforma pasó `2/2` en 4 segundos: escritorio
`1280×720` y móvil táctil con viewport lógico `390×844`, sin overflow global. La
[captura administrativa de escritorio](../../frontend/cypress/screenshots/academic-organization.cy.ts/academic-organization-admin-2026-2027.png)
es la referencia visual del corte: selector `2026-2027 (actual)`, 21
asignaciones, 21 grupos docentes, cero pertenencias activas, cero sesiones y 18
incidencias de migración controladas.

La pantalla tiene cinco áreas:

- **Grupos**: grupos docentes, vigencia, alumnado, sesiones y acciones.
- **Asignaciones**: autorizaciones de profesor y sus capacidades.
- **Horario**: series de sesiones del curso.
- **Calendario lectivo**: fuente canónica de jornadas que afectan o no a las
  clases, separada del calendario general.
- **Transferencias**: solicitudes pendientes que requieren decisión admin.

Las tarjetas superiores resumen asignaciones, grupos, pertenencias, sesiones,
transferencias e incidencias de migración. Un aviso `LEGACY_GROUPS` no es un
error: indica grupos conservados en modo compatible. Un aviso
`MEMBERSHIP_MIGRATION_ISSUES` sí requiere seguimiento del backfill, sin asignar
automáticamente los casos ambiguos. `ACADEMIC_OUTBOX_DEAD_LETTER` indica
entregas agotadas que requieren revisión técnica, no una repetición manual de
la operación de negocio.

En el cierre productivo quedaron **18 casos legacy ambiguos en cuarentena** y
103 pertenencias inferidas con su proyección completa. El aviso de esos 18 casos
es una cola administrativa controlada: no significa que el backfill haya
fallado ni que falten filas del roster para las 103 migradas. Mantenerlos
aislados hasta que exista una decisión auditada; no elegir una coincidencia por
intuición ni cerrar la incidencia con SQL manual.

## 2. Preparación

Antes de crear organización deben existir y estar correctos:

- curso académico, con fechas y sin archivar;
- asignatura;
- ficha docente pública activa;
- grupos base del mismo curso;
- franjas y aulas activas.

Si falta un catálogo, la pantalla muestra un aviso y no debe continuarse con
información parcial. Corregir el catálogo, recargar y comprobar el curso.

## 3. Crear una asignación docente

1. Pulsar **Asignación docente**.
2. Seleccionar asignatura y profesor.
3. Elegir los grupos base que podrá usar. Si no se elige ninguno, el profesor
   no podrá añadir un grupo base al crear su grupo.
4. Elegir franjas y aulas autorizadas. En el backend, una lista vacía en estos
   dos alcances significa que no se restringe por catálogo; usarla solo si esa
   amplitud es intencional.
5. Limitar la vigencia al curso.
6. Seleccionar `Borrador` o `Activa`.
7. Conceder por separado:
   - crear grupos;
   - gestionar alumnado;
   - gestionar horario.
8. Escribir un motivo administrativo específico de al menos 10 caracteres.
9. Confirmar y verificar la fila creada.

La autorización no matricula alumnos, no crea sesiones y no concede acceso
fuera de su alcance. Administración es el único rol que puede crearla.

## 4. Crear un grupo docente

1. Pulsar **Grupo docente**.
2. Escoger la asignación autorizante.
3. Dar un nombre claro al grupo.
4. Seleccionar únicamente grupos base permitidos por la autorización.
5. Indicar horas semanales previstas y vigencia.
6. Justificar la creación y confirmar.

El estado real depende de la autorización: con autorización activa nace
`active`; con autorización en borrador nace `draft`. El mensaje visual no debe
usarse como evidencia: comprobar la etiqueta de la tabla.

No crear otro grupo para “renombrar” uno existente. El ID del grupo conserva
las referencias históricas. El contrato canónico permite editarlo y recorrer
`draft/legacy → active → finalized → archived`. Los controles forman parte de
la release desplegada; si una acción no aparece, revisar estado, versión y
permisos antes de escalar, sin sustituirla por SQL.

### Ciclo de vida seguro

- Editar exige la versión mostrada y un motivo. El backend no permite acortar
  vigencia dejando alumnado, sesiones o docentes fuera.
- Una autorización `active` debe suspenderse antes de archivarse; el archivo
  solo acepta `draft`, `suspended` o `ended`, sin actividad dependiente y con
  todos sus grupos ya archivados.
- Finalizar exige cerrar antes membresías, sesiones y docencia adicional.
- Archivar solo es posible después de finalizar y nunca elimina el grupo.
- Una asignación docente no puede suspenderse/archivarse mientras conserve
  grupos o sesiones activos; sus alcances no pueden excluir recursos ya usados.

## 5. Abrir la ficha contextual

En **Grupos**, pulsar **Abrir**. La ficha muestra asignatura, estado, vigencia,
conteos, docentes y sesiones. Administración puede ver el roster completo,
aunque la pantalla actual prioriza resumen, profesorado y horario.

Si el grupo está `finalized` o `archived`, es de solo lectura. Un grupo legacy
puede consultarse; cualquier normalización debe seguir un plan explícito, no
crear/borrar filas manualmente.

## 6. Incorporar o transferir alumnado

1. Pulsar **Alumnado** en el grupo destino.
2. Buscar en la bolsa autorizada y elegir la **fecha efectiva**.
3. Pulsar **Revisar alta**. Todavía no se escribe nada.
4. Revisar:
   - alumno y destino;
   - grupos/profesores/familias afectados;
   - conflictos horarios y grupos origen;
   - si requiere aprobación.
5. Escribir un motivo de negocio que explique la decisión.
6. Pulsar **Confirmar incorporación** o **Solicitar transferencia** según el
   resultado.

Como admin, el cambio directo está permitido tras superar conflictos y
versiones. Si el alumno ya pertenece al destino, no repetir ni usar otro
endpoint. Una transferencia cierra la pertenencia incompatible desde la fecha
y crea la nueva; no borra historial.

### Alta por lote

El contrato batch acepta de 1 a 100 alumnos. Primero muestra el resumen
`solicitados/accionables/necesitan aprobación/ya pertenecen`. La confirmación
es deliberadamente todo-o-nada: si un solo alumno requiere aprobación, ya está
en el destino o cambió desde el preview, no se incorpora ninguno. No divida el
lote para ocultar el caso bloqueado; resuélvalo individualmente y repita el
preview del conjunto.

### Solicitudes pendientes

En **Transferencias**:

1. Abrir el curso correcto y recargar antes de decidir.
2. Revisar alumno, destino, fecha y versión.
3. Pulsar **Aprobar** o **Rechazar**.
4. Escribir siempre un motivo de al menos 10 caracteres.

Al aprobar se calcula otra vez el impacto. Si aparece `stale`, no insistir: la
solicitud ha quedado obsoleta y se debe iniciar una previsualización nueva. Si
otro admin ya decidió, se devuelve conflicto y hay que recargar.

## 7. Crear una sesión

1. Pulsar **Sesión** globalmente o **Horario** en un grupo.
2. Elegir grupo, día, hora exacta de inicio y fin, aula y vigencia. Las líneas
   de 30 minutos son una guía visual, no celdas obligatorias.
3. Elegir recurrencia:
   - **Semanal**: todas las semanas;
   - **Semana A/B**: seleccionar A o B;
   - **Quincenal**: seleccionar A o B; el ancla sigue siendo el inicio de la
     vigencia;
   - **Puntual**: indicar la fecha concreta.
4. Pulsar **Comprobar impacto**.
5. Revisar conflictos de alumnos, profesores y aulas. Los autorizados siguen
   visibles; los bloqueantes deshabilitan la confirmación.
6. Confirmar solo si el impacto representa la intención real.

Si el grupo cambia entre preview y confirmación, aparece un error de versión o
`STALE_SESSION_PREVIEW`. Volver al formulario, recargar y revisar; no intentar
forzar la respuesta antigua.

Las excepciones de sesión y autorizaciones de solapamiento son rutas admin sin
UI en esta pantalla. Deben ejecutarse con una herramienta interna revisada que
muestre preview, motivo y resultado; no con SQL manual.

Editar o mover una serie usa el mismo preview de impacto y exige permiso en
origen y destino. Para archivar, revisar primero `archive-impact`: muestra
ocurrencias, alumnado, docentes, aulas y avisos afectados. Confirmar con su hash
y versión; el archivo es lógico y no borra excepciones ni historia.

La vista **Horario semanal** permite arrastrar una clase en pasos de cinco
minutos y el asa inferior permite cambiar su duración. **Por aulas** añade el
cambio de aula al mismo gesto. Ratón, pantalla táctil y teclado conservan la
duración al mover; el formulario permite escribir el minuto exacto. Dos clases
contiguas comparten borde, mientras que una pausa real mantiene una altura
proporcional a sus minutos.

## 8. Calendario lectivo

El calendario lectivo canónico es distinto de los avisos del calendario
general. Una entrada de `calendar_events` no cancela clase. En la superficie de
**Calendario lectivo**:

1. seleccionar curso y fecha dentro de su vigencia;
2. elegir tipo, nombre y si `affectsClasses`;
3. escribir motivo y guardar;
4. para corregir, recargar la versión antes de editar;
5. para retirar, usar **Archivar**, nunca borrar.

Solo una entrada activa de tipo `holiday` o `no_classes` con
`affectsClasses = true` elimina las ocurrencias base del motor académico. Los
demás tipos siguen siendo información canónica del curso, pero no suprimen
clase aunque se marque ese campo. Todo cambio dispara invalidación a perfiles
afectados. Profesorado puede leer; solo Administración crea, edita o archiva.

## 9. Asistencia por sesión

La asistencia diaria existente continúa operativa y no se sustituye. La nueva
vista por sesión se usa cuando se necesita atribuir la asistencia a una
ocurrencia concreta:

1. abrir una sesión y fecha que realmente tenga ocurrencia;
2. revisar el roster efectivo de esa fecha, no el roster actual;
3. marcar de 1 a 100 alumnos y justificar estados/detalles cuando corresponda;
4. guardar con un motivo; el cliente envía las versiones de sesión y grupo
   leídas con el roster y, al corregir una fila existente, también su versión;
5. ante conflicto, recargar: no sobrescribir la corrección de otra persona.

El registro conserva grupo, curso y el snapshot inmutable de hora, aula, zona
y conjunto de docentes efectivos. El docente/usuario de la última marcación
es metadato de la corrección, no sustituye ese snapshot. Admin puede corregir
cursos anteriores no archivados; un curso
archivado es de solo lectura. No copiar datos entre asistencia diaria y por
sesión ni inferir automáticamente una sesión para registros legacy.

## 10. Auditoría y supervisión

Después de una operación relevante:

- comprobar que el grupo/roster/horario se recarga;
- registrar el `correlationId` técnico si hace falta abrir incidencia;
- consultar operaciones con `GET /api/academic-organization/audit` y verificar
  por separado la cadena con `GET /api/evaluations/audit-log/verify`;
- revisar por conteo el outbox pendiente/fallido, sin copiar payloads con IDs a
  canales generales.

El resumen admin expone `deadLetterEvents` y el aviso
`ACADEMIC_OUTBOX_DEAD_LETTER` cuando existen sobres agotados. Un evento llega a
`dead_letter` al agotar 10 intentos. Debe investigarse por
correlación/código seguro; no se elimina ni se vuelve a `pending` por SQL sin un
procedimiento aprobado. Los sobres entregados se conservan 90 días; auditoría
y notificaciones no participan en esa limpieza.

Una notificación en tiempo real solo actualiza la vista; la fuente sigue siendo
la API. Si no llega, una recarga manual debe mostrar el estado confirmado.

Como evidencia de cierre, la asistencia y las pertenencias pasaron `12/12`
comprobaciones conductuales y dos carreras PostgreSQL reales sobre una copia
aislada de producción. Cada carrera dejó una sola fila, el rollback/cleanup fue
limpio, el verificador posterior quedó a cero y la copia se eliminó. Esto no
autoriza pruebas ni SQL manual desde Administración: producción y el backup no
se modificaron.

## 11. Operaciones con Secretaría

### Enlace exacto del curso

En Secretaría, abrir **Configuración → Cursos escolares** con rol
`secretaria_admin`. En la columna **MW Panel**, pulsar **Enlazar exacto**. El
cliente solo envía el ID del curso de Secretaría: el servidor busca por nombre,
fecha inicial y fecha final exactos y no permite escoger manualmente un ID de
MW Panel.

Confirmar únicamente si esos tres datos representan el mismo curso. Un
resultado `already_linked` es un replay seguro; ausencia de coincidencia,
ambigüedad, enlace previo distinto o reutilización del mismo curso público se
resuelven corrigiendo catálogos, nunca sobrescribiendo por SQL. La operación
queda protegida por la unicidad y el trigger de auditoría de la migración 048
aplicada en producción. El curso 2026-2027 ya quedó enlazado de este modo; la
repetición exacta confirmó la respuesta idempotente esperada.

### Réplica docente

Esta operación se realiza en `secretaria.mundoworld.school`, sección
**Profesores**, y solo aparece a `secretaria_admin`. La misma cuenta debe ser
`admin` en MW Panel.

### Estados

- **Sincronizado** (`linked`): no actuar.
- **Listo para replicar** (`ready`): el caso puede completarse de forma segura.
- **Sin cuenta vinculada** (`no_account`): vincular primero una identidad.
- **Revisión manual**: identidad ausente/inactiva, rol incorrecto o enlace
  incompatible. No cambiar el rol ni el enlace para hacer desaparecer el aviso
  sin investigar.

### Operación manual

1. Esperar a que cargue el estado.
2. En una fila `ready`, pulsar **Replicar**, o usar el botón masivo para todos
   los `ready`.
3. Revisar el preview: número accionable y bloqueado.
4. Confirmar. El sistema no crea otra identidad ni contraseña.
5. Revisar los totales. Un lote puede tener éxitos y bloqueos a la vez.
6. Recargar y comprobar que los éxitos pasan a **Sincronizado**.

Crear o completar una cuenta docente desde **Accesos / Equipo** intenta esta
réplica automáticamente. Un aviso de “ficha pendiente” no invalida la cuenta
local: ir a Profesores, revisar el estado y ejecutar el flujo manual.

Durante la ventana productiva, 6 docentes ya estaban sincronizados. Un preview
identificó 2 accionables y una única llamada controlada a `reconcile` terminó
con `succeeded = 2`; el resultado final fue `8/8` enlazados y cero casos
bloqueados. Este conteo es evidencia de la ventana, no una instrucción para
volver a ejecutar el lote sin un preview nuevo.

## 12. Respuesta a errores

| Mensaje/código | Acción administrativa |
|---|---|
| Falta permiso/capacidad | Revisar titular, estado y capacidades; no ampliar permisos por SQL |
| Cambio retroactivo reservado a Administración | Confirmar fecha y rol; documentar por qué es retroactivo |
| `STALE_TRANSFER_PREVIEW` / `STALE_SESSION_PREVIEW` | Recargar, repetir preview y revisar diferencias |
| Grupo modificado por otra persona | Recargar versión; no repetir con datos antiguos |
| `ACADEMIC_SCHEDULE_CONFLICT` | Corregir horario o tramitar una excepción admin justificada |
| `GROUP_NOT_READY_FOR_TERMINAL_STATE` | Cerrar alumnado, sesiones y docentes adicionales antes de finalizar/archivar |
| `TEACHING_ASSIGNMENT_HAS_ACTIVE_DEPENDENCIES` | Finalizar/archivar actividad dependiente antes de suspender la autorización |
| `STALE_BATCH_PREVIEW` / `BATCH_REQUIRES_APPROVAL` / `BATCH_NOT_ACTIONABLE` / `BATCH_SOURCE_MEMBERSHIP_CHANGED` | No hubo alta parcial; recargar, repetir el preview completo y resolver los casos señalados |
| `STALE_SESSION_ARCHIVE_PREVIEW` | La serie o su impacto de archivo cambiaron; repetir `archive-impact` |
| `ACADEMIC_GROUP_TEACHER_CONFLICT` | Corregir vigencia/docente adicional o resolver el conflicto horario antes de asignar |
| `ACADEMIC_SCHEDULE_EXCEPTION_CONFLICT` | La excepción propuesta genera otro solapamiento; revisar el impacto, no forzar por SQL |
| Asistencia cambió; recargue | Recargar versiones; no repetir como alta nueva |
| Evento lectivo archivado/calendario cambió | Recargar calendario y respetar el archivo lógico/versionado |
| Clave de idempotencia usada con otros datos | No reciclarla; investigar el cliente si era un retry |
| Operación en curso | Esperar resultado/recargar; no abrir solicitudes paralelas |
| `CONCURRENT_UPDATE` en réplica | Reconsultar estado y reintentar con la misma correlación si se perdió la respuesta |
| `link_conflict` / rol incompatible | Escalar para conciliación manual; no reasignar ni promover automáticamente |
| MW Panel no disponible desde Secretaría | No hubo cambio parcial; conservar la cuenta local y reintentar tras salud |

## 13. Privacidad

- No incluir nombres, correos, motivos reales o capturas de rosters en tickets
  generales.
- Usar correlación, código de error, curso sintético y conteos.
- No pegar JWT, cabeceras Authorization ni claves de idempotencia reales.
- No exportar la auditoría completa para demostrar una única operación.
