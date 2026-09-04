# Réplica segura de docentes de Secretaría a MW Panel

## Propósito y propiedad del dato

MW Panel continúa siendo propietario de la identidad (`public.users`), el perfil
(`public.user_profiles`) y la ficha docente escolar (`public.teachers`).
Secretaría conserva su ficha operativa de academia (`secretaria.teachers`) y
solo almacena los dos enlaces (`user_id` y `mwpanel_teacher_id`).

La réplica **nunca crea otra cuenta**. Solo actúa cuando la ficha local ya tiene
un `user_id` válido, activo y con rol `teacher` en MW Panel. Si el usuario tiene
otro rol, si un enlace apunta a otra identidad o si falta la cuenta, el caso se
bloquea para revisión manual; el sistema no cambia roles ni resuelve
ambigüedades automáticamente.

## Flujo

1. Un administrador de Secretaría solicita estado, previsualización o réplica
   al proxy `/api/secretaria/teacher-replication`.
2. El proxy exige `secretaria_admin` y reenvía el JWT original, sin firmar una
   identidad técnica ni registrar credenciales.
3. MW Panel vuelve a autenticar la identidad y exige `public.users.role=admin`
   en `/api/admin/secretaria-teacher-replication`.
4. Para cada docente se abre una transacción `SERIALIZABLE`, se bloquean la
   ficha local y el usuario público y se garantiza, en ese orden:
   `user_profiles` → `teachers` → enlace local → auditoría.
5. El asignador de número de empleado usa un advisory lock transaccional y la
   restricción única de `public.teachers.employeeNumber` como garantía final.
6. El `NOTIFY` de tiempo real nace del registro de auditoría exitoso. PostgreSQL
   solo lo entrega después del commit; una transacción revertida no genera un
   evento visible.

Cada docente constituye una unidad atómica. En un lote, un registro histórico
inválido no revierte los válidos: el resultado enumera éxitos y bloqueos por
separado. Repetir una petición confirmada con el mismo `correlationId` devuelve
su `new_state` guardado y no repite la mutación.

## Contrato de API

Todos los endpoints requieren administración en ambos sistemas.

- `GET /api/secretaria/teacher-replication/status?includeInactive=false`
  devuelve `localTeacherId`, `mwPanelTeacherId`, `state`, `actionable`,
  `missingProfile` y un mensaje administrativo. No devuelve nombres ni correos.
- `POST /api/secretaria/teacher-replication/preview`
  recibe `{ teacherIds: uuid[1..100], correlationId?: uuid }` y no escribe.
- `POST /api/secretaria/teacher-replication/reconcile`
  recibe `{ teacherIds, correlationId?, mode?, dryRun? }`. `mode` admite
  `manual`, `automatic` o `backfill`.

Estados: `linked`, `ready`, `no_account`, `inactive_local`,
`identity_missing`, `user_inactive`, `role_mismatch` y `link_conflict`.

El frontend ofrece la dirección simétrica a «Importar de MW Panel»: estado por
fila, reconciliación individual y reconciliación masiva con previsualización.
Al crear una cuenta de profesor vinculada o completar su ficha desde Equipo, se
intenta la réplica automática. Si falla, la cuenta local sigue siendo válida y
el caso queda visible para reconciliación manual.

## Despliegue (no ejecutado por este cambio)

No usar `migration:run` en esta instalación. Antes de desplegar:

```bash
docker exec mw-panel-db-prod pg_dump -U mwpanel -d mwpanel -n secretaria -Fc -f /tmp/secretaria-before-teacher-replication.dump
docker exec -i mw-panel-db-prod psql -X -U mwpanel -d mwpanel < /opt/mw-secretaria/scripts/teacher-replication-preflight.sql
docker exec -i mw-panel-db-prod psql -X -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel < /opt/mw-secretaria/migrations/047_teacher_replication_to_mwpanel.sql
```

El preflight es de solo lectura y debe devolver cero duplicados. La migración
también aborta antes de crear índices si detecta enlaces ambiguos.

Después se despliegan, en este orden, backend MW Panel, backend Secretaría y
frontend Secretaría. Verificar salud antes de habilitar la acción en la UI.

## Backfill controlado

El script no contiene SQL de escritura ni accede directamente a tablas. Usa la
misma API, permisos, transacción y auditoría que la interfaz. Por defecto solo
previsualiza y no muestra datos personales:

```bash
MW_REPLICATION_TOKEN_FILE=/run/secrets/mw-admin.jwt \
  node /opt/mw-secretaria/scripts/reconcile-teachers-to-mwpanel.mjs
```

La escritura exige `--apply` explícito:

```bash
MW_REPLICATION_TOKEN_FILE=/run/secrets/mw-admin.jwt \
  node /opt/mw-secretaria/scripts/reconcile-teachers-to-mwpanel.mjs --apply
```

La auditoría previa detectó dos fichas activas enlazadas a identidades públicas
de profesor pero aún sin `public.teachers`. No se ha ejecutado el backfill ni se
ha desplegado este cambio en producción.

## Verificación posterior

```sql
SELECT result, count(*)
  FROM secretaria.teacher_replication_audit
 GROUP BY result;

SELECT count(*) AS unresolved
  FROM secretaria.teachers st
  JOIN public.users u ON u.id=st.user_id AND u.role::text='teacher' AND u."isActive"
  LEFT JOIN public.teachers pt ON pt."userId"=st.user_id
 WHERE st.is_active AND pt.id IS NULL;
```

Además:

- comprobar `GET /api/teachers/me` con una cuenta promovida;
- comprobar que sus grupos de academia siguen visibles;
- repetir una llamada con el mismo `correlationId` y confirmar `replayed=true`;
- observar un único refresco funcional de la lista tras el commit;
- revisar que los logs no contienen nombres, correos, token ni contraseña.

## Reversión

Primero se revierte el código de los tres artefactos para impedir nuevas
réplicas. Después se conserva una copia de la auditoría y se puede revertir el
esquema aditivo:

```sql
BEGIN;
DROP TRIGGER IF EXISTS trg_notify_teacher_replication ON secretaria.teacher_replication_audit;
DROP TRIGGER IF EXISTS trg_teacher_replication_audit_immutable ON secretaria.teacher_replication_audit;
DROP FUNCTION IF EXISTS secretaria.fn_teacher_replication_audit_immutable();
DROP TABLE IF EXISTS secretaria.teacher_replication_audit;
ALTER TABLE secretaria.teachers DROP CONSTRAINT IF EXISTS uq_secretaria_teachers_mwpanel_teacher_id;
ALTER TABLE secretaria.teachers DROP CONSTRAINT IF EXISTS uq_secretaria_teachers_user_id;
COMMIT;
```

Esta reversión elimina solo la infraestructura nueva. **No borra
`public.teachers` ni perfiles creados**, porque podrían haber adquirido
referencias académicas tras el despliegue. Una despromoción de datos requiere
comprobar referencias y autorización caso por caso; nunca debe automatizarse.
