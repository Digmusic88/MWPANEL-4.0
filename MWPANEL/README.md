# MW Panel

Plataforma académica de Mundo World School. En el repositorio consolidado,
`MWPANEL/` contiene este proyecto y la raíz contiene Secretaría; ambos
comparten usuarios y la base PostgreSQL.

## Componentes

- `backend/`: API NestJS, TypeORM, migraciones y pruebas Jest.
- `frontend/`: aplicación React, TypeScript, Vite, Vitest y Cypress.
- `database/`: inicialización destinada únicamente a instalaciones nuevas.
- `scripts/`: mantenimiento y comprobaciones operativas versionables.
- `deploy/`, `nginx/` y `monitoring/`: configuración de infraestructura.
- `docs/`: especificaciones técnicas y decisiones de implementación.

## Desarrollo

Instala todas las dependencias desde esta carpeta:

```bash
npm run install:all
```

También puedes trabajar con cada aplicación por separado:

```bash
npm --prefix backend run start:dev
npm --prefix frontend run dev
```

Validación habitual:

```bash
npm test
npm run build
npm run lint
```

Los comandos raíz delegan en `backend/package.json` y
`frontend/package.json`. Los tests E2E se ejecutan con `npm run test:e2e`.

## Base de datos

Las migraciones operativas están registradas en
`backend/src/database/operational-data-source.ts`. Comprueba siempre el ledger
antes de aplicar una migración:

```bash
cd backend
DB_HOST=127.0.0.1 npm run migration:show
DB_HOST=127.0.0.1 npm run migration:run
```

No ejecutes `database/init.sql` sobre una base existente.

## Integración con Secretaría y Hermes

MW Panel y Secretaría comparten la identidad de `public.users`. Un profesor
puede crear una API key Hermes desde cualquiera de los dos paneles; la misma
clave de solo lectura funciona en ambas plataformas.

La especificación operativa, recursos y ejemplos están en
[la guía de Hermes](../docs/HERMES_API.md).

## Producción

La topología actual no está administrada completamente por el Compose
versionado. No ejecutes un rebuild o un `docker compose up` sobre el servidor
vivo sin revisar antes [la guía de despliegue actual](DEPLOY.md), capturar la
configuración efectiva y preparar rollback.

`npm run docker:prod:config` solo valida la expansión del Compose; no despliega
servicios.

## Seguridad

- Nunca versiones `.env`, credenciales de Google, cookies, JWT, claves,
  uploads, dumps o backups.
- Los PDF operativos de `backend/manuals/` se aprovisionan fuera de Git hasta
  que sus capturas estén anonimizadas.
- Usa exclusivamente plantillas `*.example` y secretos del entorno.
- Ejecuta el escaneo de secretos y las cuatro compilaciones antes de publicar.
