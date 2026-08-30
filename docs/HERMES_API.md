# API de integración de Hermes

Esta guía describe el contrato operativo de solo lectura que permite a Hermes
consultar el panel docente de **MW Panel** y **Secretaría** con una sola API key.
La credencial pertenece al profesor, se guarda en una tabla común y puede
crearse, consultarse o revocarse desde cualquiera de las dos plataformas.

## Resumen del contrato

- Versión de la API: `v1`.
- Propósito de la credencial: `hermes`.
- Scope compartido: `teacher_panel:read`.
- Formato de la clave: `mwpk_v1_<uuid>_<base64url32>`.
- Métodos permitidos con API key: `GET` y `HEAD`.
- Máximo: 10 claves activas por profesor, contando las creadas en ambas
  plataformas.
- Una clave creada en MW Panel funciona en Secretaría y viceversa.
- Una revocación realizada en cualquiera de los dos paneles invalida la clave
  inmediatamente en ambos.

La API key da acceso a los recursos de lectura presentes y a los que se añadan
en el futuro bajo `teacher_panel:read`. No concede acceso de escritura ni amplía
la visibilidad que ya tiene el profesor dentro de cada plataforma.

## Hosts y rutas base

| Uso                   | Producción                                                                  | Ruta relativa                           |
| --------------------- | --------------------------------------------------------------------------- | --------------------------------------- |
| Gestión en MW Panel   | `https://plataforma.mundoworld.school/api/integrations/api-keys`            | `/api/integrations/api-keys`            |
| Lectura en MW Panel   | `https://plataforma.mundoworld.school/api/integrations/v1`                  | `/api/integrations/v1`                  |
| Gestión en Secretaría | `https://secretaria.mundoworld.school/api/secretaria/integrations/api-keys` | `/api/secretaria/integrations/api-keys` |
| Lectura en Secretaría | `https://secretaria.mundoworld.school/api/secretaria/integrations/v1`       | `/api/secretaria/integrations/v1`       |

En desarrollo o preproducción se conserva la ruta relativa y se sustituye el
origen. Los ejemplos siguientes usan:

```bash
export MW_PANEL_API='https://plataforma.mundoworld.school/api'
export SECRETARIA_API='https://secretaria.mundoworld.school/api'
```

## Crear, listar y revocar claves

Los endpoints de gestión requieren la sesión JWT normal del profesor. Una API
key de Hermes no puede crear ni revocar otras claves.

En la interfaz, MW Panel lo muestra en `/teacher/settings`, pestaña
**Integraciones**. En Secretaría se encuentra en el menú **Docencia → Integraciones y API**
para los usuarios con acceso docente. Ambas vistas permiten crear, copiar la
clave recién generada, listar sus metadatos y revocarla.

### Crear desde MW Panel

```http
POST /api/integrations/api-keys
Authorization: Bearer <jwt-de-sesion-del-profesor>
Content-Type: application/json

{
  "name": "Hermes del portátil",
  "expiresAt": "2027-08-30T00:00:00.000Z"
}
```

- `name` es opcional, debe tener entre 1 y 80 caracteres y por defecto es
  `Hermes`.
- `expiresAt` es opcional y, si se envía, debe ser una fecha futura ISO 8601.

Ejemplo sin incluir credenciales reales en el comando:

```bash
read -rsp 'JWT de sesión de MW Panel: ' MW_PANEL_SESSION_JWT
printf '\n'
export MW_PANEL_SESSION_JWT

curl --fail-with-body --silent --show-error \
  --request POST \
  --header "Authorization: Bearer ${MW_PANEL_SESSION_JWT}" \
  --header 'Content-Type: application/json' \
  --data '{"name":"Hermes del portátil"}' \
  "${MW_PANEL_API}/integrations/api-keys"
```

### Crear desde Secretaría

```http
POST /api/secretaria/integrations/api-keys
Authorization: Bearer <jwt-de-sesion-del-profesor>
Content-Type: application/json

{
  "name": "Hermes del portátil"
}
```

Secretaría admite `name` opcional, con un máximo de 80 caracteres, y crea la
clave sin caducidad. Si se necesita `expiresAt`, debe crearse desde MW Panel.

```bash
read -rsp 'JWT de sesión de Secretaría: ' SECRETARIA_SESSION_JWT
printf '\n'
export SECRETARIA_SESSION_JWT

curl --fail-with-body --silent --show-error \
  --request POST \
  --header "Authorization: Bearer ${SECRETARIA_SESSION_JWT}" \
  --header 'Content-Type: application/json' \
  --data '{"name":"Hermes del portátil"}' \
  "${SECRETARIA_API}/secretaria/integrations/api-keys"
```

Ambos `POST` responden con HTTP `201` y comparten este contrato público mínimo:

```text
{
  "apiKey": "<clave-completa; solo aparece en esta respuesta>",
  "key": {
    "id": "<uuid>",
    "name": "Hermes del portátil",
    "prefix": "mwpk_v1_<uuid>_",
    "scopes": ["teacher_panel:read"],
    "createdAt": "<fecha ISO>",
    "lastUsedAt": null,
    "expiresAt": null,
    "revokedAt": null
  }
}
```

Secretaría añade actualmente `purpose`, `createdByPlatform`,
`lastUsedPlatform` y `active`. Los consumidores deben usar el contrato mínimo e
ignorar campos adicionales para mantener la compatibilidad entre plataformas.

### La clave completa se muestra una sola vez

Solo el `POST` devuelve `apiKey`. La base de datos conserva el SHA-256 de la
credencial, no el secreto recuperable. Los listados posteriores muestran el
prefijo no secreto para poder identificarla.

Antes de cerrar la respuesta o el diálogo de creación:

1. Copiar la clave completa al almacén seguro usado por Hermes.
2. Probar `manifest` en las dos plataformas.
3. Si se pierde la clave, crear otra y revocar la anterior; no puede recuperarse.

Para cargarla en la sesión actual sin escribirla en el historial del shell:

```bash
read -rsp 'API key de Hermes: ' HERMES_API_KEY
printf '\n'
export HERMES_API_KEY
```

### Listar claves

```http
GET /api/integrations/api-keys
GET /api/secretaria/integrations/api-keys
Authorization: Bearer <jwt-de-sesion-del-profesor>
```

La respuesta es `{ "data": [<metadatos>] }`. Incluye claves activas, caducadas
y revocadas, ordenadas de más reciente a más antigua, hasta un máximo de 100.
Nunca incluye la clave completa ni su hash.

### Revocar desde cualquiera de los paneles

El identificador se obtiene de `key.id` al crear o de `data[].id` al listar.

```http
DELETE /api/integrations/api-keys/:id
DELETE /api/secretaria/integrations/api-keys/:id
Authorization: Bearer <jwt-de-sesion-del-profesor>
```

- MW Panel responde `204 No Content`.
- Secretaría responde `200` con `{ "ok": true, "id": "<uuid>" }`.

Solo el propietario puede revocar su clave. Secretaría acepta repetir la
revocación de una clave propia; MW Panel busca una clave propia todavía activa.
En ambos casos la misma fila común queda revocada para las dos APIs.

### Rotación recomendada

1. Crear una segunda clave con nombre identificable.
2. Configurar Hermes con la nueva clave.
3. Probar los dos endpoints `manifest` y, después, `me`.
4. Revocar la clave antigua desde cualquiera de los paneles.
5. Confirmar que la antigua recibe `401` en ambas plataformas.

No es necesario revocar primero: se admiten varias claves por dispositivo o
agente, con el límite común de 10 activas.

## Autenticación de las lecturas

Hermes puede enviar una de estas dos cabeceras:

```http
Authorization: Bearer <api-key>
```

o:

```http
X-API-Key: <api-key>
```

Se recomienda `Authorization: Bearer`. No se debe enviar la clave en la URL, en
el cuerpo ni en las dos cabeceras a la vez. Secretaría rechaza expresamente dos
valores diferentes; el comportamiento de precedencia de MW Panel no debe
utilizarse como parte del contrato.

Ejemplo con la variable `HERMES_API_KEY`:

```bash
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${MW_PANEL_API}/integrations/v1/manifest"
```

La variante con `X-API-Key` es:

```bash
curl --fail-with-body --silent --show-error \
  --header "X-API-Key: ${HERMES_API_KEY}" \
  "${SECRETARIA_API}/secretaria/integrations/v1/manifest"
```

## Descubrimiento e identidad

Hermes debería descubrir las capacidades en cada arranque o actualización, en
lugar de mantener una lista rígida de recursos.

### `manifest`

```bash
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${MW_PANEL_API}/integrations/v1/manifest"

curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${SECRETARIA_API}/secretaria/integrations/v1/manifest"
```

Ambos manifiestos indican `apiVersion`, `platform`, el scope requerido,
`readOnly` y los recursos disponibles. Los nombres de algunos campos difieren:
MW Panel devuelve el scope dentro de `authentication.requiredScope`; Secretaría
lo devuelve como `requiredScope` y publica además la ruta de cada recurso.

Hermes debe usar `platform` y `apiVersion` para elegir el adaptador adecuado, y
debe tolerar campos nuevos.

### `me`

```bash
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${MW_PANEL_API}/integrations/v1/me"

curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${SECRETARIA_API}/secretaria/integrations/v1/me"
```

MW Panel devuelve la identidad en `user` y los datos no secretos de la
credencial en `credential`. Secretaría devuelve `userId`, `email`,
`secretariaTeacherId`, `scopes`, `available` y `unavailableReason`.

Que una clave sea válida no implica que exista el perfil docente local en las
dos plataformas:

- En MW Panel, `teacherId` puede ser `null`. `tasks` y `schedule` se anuncian
  como no disponibles y devuelven listas vacías; `staff-tasks` y
  `calendar-events` siguen pudiendo resolverse por la identidad común.
- En Secretaría, si falta el profesor activo enlazado por
  `secretaria.teachers.user_id` o su rol `secretaria_teacher`, `available` es
  `false`, `unavailableReason` es `teacher_profile_not_mapped` y todos los
  recursos se devuelven vacíos.

Este estado no invalida la clave ni exige crear otra. Hay que corregir el enlace
del perfil docente y reutilizar la misma credencial.

## Recursos de MW Panel

### Descubrir recursos

```bash
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  "${MW_PANEL_API}/integrations/v1/resources"
```

Este endpoint devuelve descriptores en `data`, no los datos de todos los
recursos. Cada descriptor incluye `resource`, `description`, `schemaVersion`,
`available` y `requiresTeacherProfile`.

### Recursos iniciales

| Recurso           | Contenido                                                                                                   | Perfil local                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `tasks`           | Tareas académicas creadas por el profesor, materia/grupo y contadores de entregas y correcciones pendientes | Requiere `teacherId`                      |
| `staff-tasks`     | Tareas de claustro creadas por el usuario o asignadas a él                                                  | Usa el usuario común                      |
| `calendar-events` | Eventos públicos, docentes, propios o visibles por los grupos y materias del profesor                       | Usa usuario y, cuando existe, `teacherId` |
| `schedule`        | Horario lectivo, materia, grupo, aula y curso académico                                                     | Requiere `teacherId`                      |

Lectura individual:

```bash
curl --fail-with-body --silent --show-error \
  --get \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  --data-urlencode 'limit=100' \
  --data-urlencode 'updatedSince=2026-08-01T00:00:00Z' \
  "${MW_PANEL_API}/integrations/v1/resources/tasks"
```

La envolvente es:

```text
{
  "object": "list",
  "platform": "mwpanel",
  "apiVersion": "v1",
  "resource": "tasks",
  "schemaVersion": "1.0",
  "data": [],
  "meta": {
    "count": 0,
    "limit": 100,
    "updatedSince": "2026-08-01T00:00:00Z",
    "generatedAt": "<fecha ISO>"
  }
}
```

### Filtros y límites de MW Panel

| Parámetro      | Regla                                                           | Aplicación         |
| -------------- | --------------------------------------------------------------- | ------------------ |
| `limit`        | Entero de 1 a 200; por defecto 100                              | Todos los recursos |
| `updatedSince` | Fecha/hora ISO 8601; comparación inclusiva `updatedAt >= valor` | Todos los recursos |

`tasks`, `staff-tasks` y `calendar-events` se ordenan por `updatedAt` descendente
y después por `id`. `schedule` se ordena por día, hora e `id`, aunque el filtro
incremental también usa `updatedAt`.

MW Panel v1 todavía no ofrece `cursor`, `page` ni `offset`. `meta.count` es el
número devuelto, no un total. Si `count === limit`, puede haber más filas fuera
de la respuesta. Para sincronización ordinaria, Hermes debe conservar la última
fecha procesada y consultar de nuevo con `updatedSince`, deduplicando por `id` y
`updatedAt` porque el filtro es inclusivo. Si se necesita recorrer un histórico
superior al límite con garantías, deberá añadirse paginación por cursor al
contrato antes de depender de ella.

## Recursos de Secretaría

### Descubrir y leer todos los recursos

Los descriptores están en `manifest`. A diferencia de MW Panel, este endpoint
agrega los datos de todos los recursos habilitados:

```bash
curl --fail-with-body --silent --show-error \
  --get \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  --data-urlencode 'from=2026-08-01' \
  --data-urlencode 'to=2026-08-31' \
  --data-urlencode 'limit=200' \
  "${SECRETARIA_API}/secretaria/integrations/v1/resources"
```

La respuesta incluye `platform`, `apiVersion`, `available`, `generatedAt` y un
objeto `resources` cuyas propiedades son los nombres de recurso y cuyos valores
son arrays. Si no hay perfil local, devuelve los arrays vacíos y
`unavailableReason: "teacher_profile_not_mapped"`.

### Recursos iniciales

| Recurso        | Contenido                                                                                                   | Filtros efectivos     |
| -------------- | ----------------------------------------------------------------------------------------------------------- | --------------------- |
| `agenda`       | Eventos, clases del horario, convocatorias, pruebas de nivel y días no lectivos, ordenados cronológicamente | `from`, `to`, `limit` |
| `task-records` | Registro de tareas de alumnos pertenecientes a grupos del profesor                                          | `from`, `to`, `limit` |
| `groups`       | Grupos del curso activo, programa/servicio, número de alumnos y horario semanal                             | `limit`               |
| `meetings`     | Reuniones activas o asignadas, con contadores de puntos completados y propios                               | `limit`               |
| `todo`         | Puntos de reunión incompletos y asignados al profesor                                                       | `limit`               |

Lectura individual:

```bash
curl --fail-with-body --silent --show-error \
  --get \
  --header "Authorization: Bearer ${HERMES_API_KEY}" \
  --data-urlencode 'from=2026-08-01' \
  --data-urlencode 'to=2026-08-31' \
  --data-urlencode 'limit=200' \
  "${SECRETARIA_API}/secretaria/integrations/v1/resources/agenda"
```

La envolvente individual contiene `platform`, `apiVersion`, `resource`,
`available`, `generatedAt`, `count` e `items`.

### Filtros y límites de Secretaría

| Parámetro | Regla                                                               | Valor por defecto                                  |
| --------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| `from`    | Fecha inclusiva exacta `YYYY-MM-DD`                                 | `agenda`: hoy; `task-records`: hoy menos 30 días   |
| `to`      | Fecha inclusiva exacta `YYYY-MM-DD`; no puede ser anterior a `from` | Hoy más 45 días en `agenda`; hoy en `task-records` |
| `limit`   | Entero de 1 a 500                                                   | 200                                                |

El intervalo máximo es de 366 días. `from` y `to` solo afectan a `agenda` y
`task-records`; `groups`, `meetings` y `todo` los ignoran. En la lectura agregada
se aplican a los dos recursos temporales y el mismo `limit` se aplica de manera
independiente a cada array.

Secretaría v1 tampoco ofrece `cursor`, `page`, `offset` ni total general. El
`count` individual solo cuenta los elementos de la respuesta. Para históricos
de `agenda` y `task-records`, Hermes puede recorrer ventanas de fechas no
solapadas de hasta 366 días. Los otros tres recursos son vistas acotadas de
estado actual; si pueden superar 500 filas deberá añadirse un cursor antes de
usar la API para una exportación completa.

## Códigos de respuesta y errores

| Código | Situaciones habituales                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------------------------- |
| `200`  | Lectura, listado o revocación correcta en Secretaría                                                                 |
| `201`  | Clave creada; contiene `apiKey` por única vez                                                                        |
| `204`  | Revocación correcta en MW Panel                                                                                      |
| `400`  | Nombre, UUID, límite, fecha, intervalo o `expiresAt` inválido                                                        |
| `401`  | Falta la credencial; formato, secreto o JWT inválido; clave revocada o caducada; propietario inactivo                |
| `403`  | Método de escritura con API key, scope ausente, gestión por un usuario no docente o sesión impersonada en cualquiera de los paneles |
| `404`  | Recurso fuera de la allowlist o clave inexistente, ajena o no activa al revocarla                                    |
| `409`  | Ya existen 10 claves activas para el profesor                                                                        |
| `500`  | Fallo interno no recuperable                                                                                         |

Los errores siguen la envolvente estándar de NestJS, pero el texto exacto puede
diferir entre plataformas. Hermes debe decidir por el código HTTP y no por el
mensaje traducido. Un recurso sin perfil docente local no es un error HTTP: se
representa con `available: false` o con una lista vacía.

Ante un `401`, no se debe reintentar indefinidamente: hay que comprobar si la
clave fue revocada, caducó o se desactivó al usuario. Ante un `5xx`, se recomienda
reintento exponencial con un límite. No hay contrato de reintento para métodos de
escritura porque las API keys no los permiten.

## Seguridad

- Tratar `HERMES_API_KEY` como una contraseña. Quien la posea puede leer los
  recursos docentes visibles por su propietario.
- Usar siempre HTTPS fuera de la red interna de contenedores.
- No incluirla en URLs, capturas, tickets, logs, telemetría, repositorios ni
  argumentos persistentes de procesos.
- Guardarla en el almacén de secretos del sistema operativo o en la
  configuración protegida de Hermes, con permisos exclusivos para su usuario.
- No intentar reconstruirla a partir de `prefix`: el prefijo solo identifica la
  clave en los listados.
- Crear una clave por ordenador o instalación facilita revocar un único equipo
  sin interrumpir los demás.
- Revocar inmediatamente una clave si pudo quedar expuesta. La revocación es
  común y no necesita propagación manual entre plataformas.
- La telemetría `lastUsedAt` y `lastUsedPlatform` es orientativa y se actualiza
  como máximo aproximadamente cada cinco minutos; no debe usarse como auditoría
  de cada petición.
- La API solo expone allowlists. No se debe crear un recurso genérico que acepte
  nombres de tabla, SQL, `teacherId` o `userId` proporcionados por Hermes.

Todas las consultas deben resolver la identidad desde la API key. MW Panel
limita por el usuario común y su `public.teachers`; Secretaría limita por
`secretaria.teachers.user_id` y el rol local. El cliente nunca elige la identidad
docente sobre la que consulta.

## Añadir recursos futuros sin crear nuevas claves

Una sección nueva de lectura del panel docente debe reutilizar
`teacher_panel:read` cuando tenga el mismo límite de privilegio: datos que el
profesor ya puede ver en su panel y ninguna operación de escritura. Al registrar
el recurso, todas las claves activas existentes quedan habilitadas
automáticamente; no hay que migrarlas ni emitir otras.

### En MW Panel

1. Añadir el nombre estable a `INTEGRATION_RESOURCES`.
2. Añadir su descriptor, incluyendo si requiere `teacherId`.
3. Implementar el proveedor en `IntegrationResourcesService` y conectarlo al
   selector de `read`.
4. Filtrar siempre por `principal.id` o `principal.teacherId`, nunca por un ID
   recibido en la query.
5. Mantener la envolvente común, asignar `schemaVersion` y documentar filtros,
   orden y límite.

### En Secretaría

1. Añadir el nombre estable a `TEACHER_INTEGRATION_RESOURCES`.
2. Añadir su descriptor para que aparezca en `manifest`.
3. Implementar el proveedor y conectarlo al selector `load`.
4. Resolver todos los datos mediante `principal.ownerUserId` y
   `secretaria.teachers.user_id`; no aceptar un profesor elegido por el cliente.
5. Mantener las envolventes individual y agregada y documentar los filtros que
   realmente se aplican.

### Comprobaciones obligatorias

- Prueba positiva con un profesor propietario.
- Prueba de aislamiento que demuestre que otro profesor no aparece en los
  resultados.
- Prueba sin perfil local, cuando el recurso dependa de él.
- Prueba de recurso desconocido y actualización de `manifest`.
- Límites, orden estable y validación de fechas o cursor.
- Ausencia de secretos, hashes y datos internos en respuestas o logs.
- Compatibilidad de una clave creada antes de añadir el recurso.

Debe crearse un scope nuevo —y solicitar autorización explícita— si la sección
introduce escritura, administración, datos ajenos al profesor o una categoría de
información con un límite de privilegio distinto. Añadir un recurso a la
allowlist de `teacher_panel:read` es una decisión de seguridad, no solo un cambio
de serialización.

## Secuencia recomendada para Hermes

1. Cargar `HERMES_API_KEY` desde el almacén seguro.
2. Consultar los dos `manifest` y comprobar `apiVersion === "v1"`.
3. Consultar los dos `me` y registrar qué recursos están disponibles.
4. Consumir únicamente los recursos anunciados y disponibles.
5. Deduplicar por `platform`, `resource` e `id`; los identificadores de una
   plataforma no deben suponerse globales.
6. Guardar marcas de sincronización por plataforma y recurso.
7. Volver a descubrir el manifiesto periódicamente para incorporar recursos
   futuros sin cambiar la clave.
