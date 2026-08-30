# Despliegue de producción de MW Panel

Esta guía describe la topología observada y validada en
`plataforma.mundoworld.school` el 30 de agosto de 2026. Antes de ejecutar
cualquier operación, vuelve a inspeccionar el estado real: esta documentación no
sustituye `docker inspect`, un backup verificado ni un plan de rollback.

## Fuentes canónicas

- Código de MW Panel: `/opt/mw-panel`.
- Código de Secretaría: `/opt/mw-secretaria`.
- `/opt/mw-secretaria/MWPANEL` es una copia histórica y no se despliega.
- El repositorio consolidado coloca Secretaría en la raíz y MW Panel en
  `MWPANEL/`.

## Topología actual

- Nginx se ejecuta en el host.
- Sirve MW Panel desde `/opt/mw-panel/frontend-dist`.
- Sirve Secretaría desde `/opt/mw-secretaria/frontend-dist`.
- Proxya MW Panel a `127.0.0.1:3000` y Secretaría a
  `127.0.0.1:3010`.
- PostgreSQL, Redis, `mw-panel-backend-prod` y `mw-secretaria-api` son
  contenedores existentes que no están administrados de forma completa por el
  Compose versionado.
- `mw-panel-monitor.service` puede intentar intervenir si falta el contenedor
  del backend.

Por esa deriva, **no uses en este servidor** `docker compose up`,
`systemctl restart mw-panel` ni los scripts históricos de
rebuild/restart. La normalización de todos los servicios bajo Compose debe ser
una migración independiente, con inventario de volúmenes, red, mounts y
rollback.

## Orden seguro de una release

### 1. Inspección y pruebas

Comprueba que las copias diarias han terminado y que hay espacio libre. Captura
sin secretos la configuración efectiva de cada contenedor con `docker inspect`:
imagen, command, entrypoint, usuario, mounts, puertos, red, restart policy,
healthcheck y logging.

Compila y prueba las cuatro aplicaciones antes de tocar servicios:

```bash
cd /opt/mw-panel/backend
npm ci
npm test -- --runInBand
npm run build

cd /opt/mw-panel/frontend
npm ci --legacy-peer-deps
npm run build

cd /opt/mw-secretaria/backend
npm ci
npm test
npm run build

cd /opt/mw-secretaria/frontend
npm ci
npm run build
```

Construye imágenes nuevas con una etiqueta de release única. No sobrescribas
todavía la etiqueta desde la que arrancan los contenedores vivos.

### 2. Backup puntual y migraciones

Crea un `pg_dump -Fc` de la base compartida y valida su catálogo con
`pg_restore -l`. El fichero debe quedar fuera de Git y con modo `0600`.

Para la API de Hermes se aplica **solo** la migración TypeORM registrada por MW
Panel:

```bash
cd /opt/mw-panel/backend
DB_HOST=127.0.0.1 npm run migration:show
DB_HOST=127.0.0.1 npm run migration:run
DB_HOST=127.0.0.1 npm run migration:show
/opt/mw-secretaria/scripts/contract-check.sh
```

Antes de ejecutar, la única migración pendiente debe ser
`CreateIntegrationApiKeys1792710000000`. No ejecutes además
`migrations/046_integration_api_keys.sql`: contiene el mismo contrato para
instalaciones que no usan el runner de MW Panel.

La tabla es aditiva y los servicios anteriores la ignoran. Un rollback de la
aplicación no debe eliminarla.

### 3. Smoke de imágenes

Arranca cada imagen nueva con un nombre temporal y un puerto local alternativo,
usando la misma red, entorno y mounts de solo lectura que el contenedor vivo.

- MW Panel debe responder `200` en `/api/health/status`.
- Secretaría debe responder `401` en `/api/secretaria/auth/me` sin token.

Detén los contenedores temporales antes del swap.

### 4. Swap de backends

1. Etiqueta el image ID actual de cada contenedor con una etiqueta
   `pre-<release>` para rollback.
2. Detén temporalmente `mw-panel-monitor.service`.
3. Sustituye primero `mw-panel-backend-prod` y después
   `mw-secretaria-api`.
4. Conserva exactamente nombre, command, entrypoint, usuario, mounts, puertos,
   red, restart policy, healthcheck y opciones de logging observadas.
5. Espera la comprobación de salud antes de continuar.

Nginx usa los puertos publicados en localhost, por lo que no depende de una IP
interna concreta de Docker.

Si un backend falla, elimina solo el contenedor nuevo y recréalo desde la
etiqueta `pre-<release>` con la configuración capturada. No reviertas la
migración compartida.

### 5. Frontends

Prepara cada release en un directorio hermano, partiendo del árbol servido y
superponiendo el nuevo `dist/`. Conservar temporalmente los assets con hash
anteriores permite que las pestañas ya abiertas terminen de cargar.

Verifica `index.html` y `assets/`, y después intercambia el directorio
preparado con `frontend-dist` mediante un rename atómico en el mismo
filesystem. Conserva el árbol anterior como `frontend-dist.pre-<release>` para
rollback. Nginx no necesita reiniciarse.

### 6. Verificación

```bash
nginx -t
curl -fsS http://127.0.0.1:3000/api/health/status >/dev/null
curl -sS -o /dev/null -w '%{http_code}\n'   http://127.0.0.1:3000/api/integrations/api-keys
curl -sS -o /dev/null -w '%{http_code}\n'   http://127.0.0.1:3010/api/secretaria/integrations/api-keys
/opt/mw-secretaria/scripts/contract-check.sh
```

Los dos endpoints de gestión deben devolver `401` sin sesión. Comprueba
también los dos hosts HTTPS mediante Nginx, WebSocket y logs. Finalmente,
reactiva `mw-panel-monitor.service` y ejecuta el healthcheck del sistema.

## Rollback y limpieza

- Mantén imágenes `pre-<release>`, frontends anteriores y el backup puntual
  hasta cerrar la ventana de observación.
- El rollback de backend recrea el contenedor desde su imagen anterior.
- El rollback de frontend vuelve a intercambiar atómicamente los directorios.
- No borres imágenes, releases ni backups hasta validar ambos paneles.
- Las credenciales nunca deben aparecer en comandos guardados, logs,
  documentación ni Git.
