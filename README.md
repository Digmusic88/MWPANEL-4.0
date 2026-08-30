# Secretaría — Mundo World

Aplicación administrativa de `secretaria.mundoworld.school`, conectada con MW
Panel mediante la misma identidad y base PostgreSQL. La raíz de este repositorio
contiene Secretaría y `MWPANEL/` contiene el panel académico.

## Estado

El sistema está operativo y consolidado. Secretaría usa el schema `secretaria`
y consulta las entidades académicas compartidas del schema `public`; MW Panel
continúa siendo el propietario de usuarios, profesores y estructura académica.
Las migraciones de Secretaría están en `migrations/` y el contrato entre ambas
aplicaciones está documentado en `docs/CONTRATO_MWPANEL.md`.

## Componentes

- `backend/`: API NestJS y pruebas con Node Test Runner.
- `frontend/`: aplicación React, TypeScript, Vite y Ant Design.
- `migrations/`: evolución incremental del schema `secretaria` y de contratos
  compartidos.
- `scripts/`: comprobaciones de contrato y tareas operativas versionables.
- `docs/`: arquitectura, contratos y procedimientos vigentes.
- `MWPANEL/`: código fuente, pruebas, migraciones y despliegue de MW Panel.

## Integración con Hermes

Un profesor puede generar una API key compartida desde cualquiera de los dos
paneles. La misma clave permite a Hermes descubrir y leer, en modo de solo
lectura, los recursos docentes habilitados en MW Panel y Secretaría.

Consulta [la guía completa de la API de Hermes](docs/HERMES_API.md) para las
rutas, cabeceras, recursos, límites, rotación y ampliación futura.

## Desarrollo y validación

Cada aplicación administra sus dependencias por separado:

```bash
cd backend
npm ci
npm test
npm run build

cd ../frontend
npm ci
npm run build
```

Después de aplicar migraciones en un entorno compartido, ejecuta:

```bash
./scripts/contract-check.sh
```

MW Panel dispone de sus propios comandos en `MWPANEL/backend/package.json` y
`MWPANEL/frontend/package.json`.

La topología del servidor, el orden de migraciones y el procedimiento reversible
de release se describen en [la guía de despliegue compartida](MWPANEL/DEPLOY.md).

## Seguridad y consolidación

Los ficheros `.env`, credenciales, cookies, sesiones, backups, dumps, uploads y
documentos con datos personales no pertenecen al repositorio. Usa únicamente
las plantillas `*.example` y suministra los secretos desde el entorno de cada
despliegue.

Consulta [los criterios del snapshot consolidado](CONSOLIDATION.md) antes de
publicar o reconstruir el árbol Git.
