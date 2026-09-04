# Siembra del currículo de saberes LOMLOE por ciclo — Diseño

> Proyecto de datos. Origen: el motor de auto-evaluación granular de saberes
> (desplegado 2026-07-08, ver `project_saberes_auto_evaluacion_futuro.md`) no
> rinde en la mayoría de cursos porque su catálogo de saberes (`basic_knowledge`)
> está vacío. **Implementación diferida** (el usuario aprobó diseñar ahora,
> implementar después).

## Problema (diagnóstico confirmado)

- Los `subjects` son **por curso** (100 en total; `subjects.courseId → courses`;
  code único por curso, p.ej. `LCL-1P` … `LCL-6P`, `LCL-1ESO` …). `basic_knowledge`
  tiene `subjectId` **y** `cycleId`.
- Los datos de siembra (`backend/src/database/seeds/{primaria,secundaria,infantil}-areas/*.data.ts`)
  modelan los saberes **por ciclo** (`{ cycle: 'PRIMER'|'SEGUNDO'|'TERCER', code, description }`),
  pero los scripts `*-navarra.seed.ts` los anclan TODOS a **una sola** asignatura
  por área: la del primer curso (`subjectCode: 'LCL-1P'`). Resultado: 1º Primaria
  Lengua tiene los saberes de los 3 ciclos (28+30+32=90), y 2º-6º Primaria (y casi
  todo lo demás) tienen 0.
- Estado global: de 100 asignaturas solo 29 tienen saberes; solo ~6 cursos algún
  saber. Sin catálogo de saberes de un curso, no se puede etiquetar ni auto-evaluar
  saberes ahí.
- Mapeo `courses.cycleId → cycles.order` YA existe: Primaria 1º-2º=ciclo1, 3º-4º=ciclo2,
  5º-6º=ciclo3; ESO 1º-2º=ciclo1, 3º-4º=ciclo2; Infantil 2º ciclo (3-6 años). Los
  ficheros de datos son por etapa, así que dentro de una etapa `item.cycle` mapea
  al `cycles` de esa etapa por `order` (PRIMER→1, SEGUNDO→2, TERCER→3).

## Decisiones (confirmadas con el usuario)

1. **Modelo objetivo:** cada asignatura-de-curso tiene los saberes de SU ciclo. Los
   2 cursos de un ciclo comparten el mismo catálogo (cada uno con su propia copia de
   filas, porque `basic_knowledge.subjectId` es un único curso por fila).
2. **Filas mal ubicadas (SEGUNDO/TERCER ciclo hoy colgando de 1º Primaria, ya
   referenciadas por 4230 enlaces criterio↔saber y por marcas de auto-evaluación):**
   **re-anclar** (UPDATE `subjectId`), NO borrar — las referencias apuntan al id de la
   fila, así que se conservan intactas y pasan a estar bien ubicadas. Cero orfandad.
3. Siembra idempotente (re-ejecutable sin duplicar).
4. Diseño ahora, implementación después.

## Arquitectura

### Estado final deseado

Para cada `(área, ciclo)` con datos: cada saber existe como una fila
`basic_knowledge` en **cada** asignatura-de-curso cuyo `course.cycle` = ese ciclo,
con `{ subjectId=<curso>, cycleId=<ciclo>, code, description }`.
**Clave de idempotencia:** `(subjectId, code, cycleId)`.

### Servicio de siembra: `SaberesSeedService.seedAllCycles()`

Un script/endpoint admin (patrón de los backfills ya existentes) que, por cada
fichero de datos de área (Primaria/Secundaria/Infantil), hace:

1. **Resolver los cursos-subject del área.** Del `subjectCode` base del fichero
   (p.ej. `LCL-1P`) derivar el "área" (por `name` o por prefijo de code) y buscar
   TODAS las asignaturas de esa área en la etapa: `subjects` cuyo `course.cycle`
   pertenece a la etapa del fichero. (Alternativa robusta: mapear por `subjects.name`
   = `area.areaName` dentro de la etapa; confirmar en implementación qué campo es
   fiable — `name` o un prefijo de `code`.)
2. **Para cada saber `{cycle, code, description}` del fichero:**
   - Resolver el `cycle` real (row de `cycles`) de la etapa por `order`.
   - Para cada asignatura-de-curso cuyo `course.cycleId` = ese cycle:
     `upsert` de `basic_knowledge` por `(subjectId, code, cycleId)`:
     si no existe, crear; si existe, dejar (o refrescar `description`/`order`).
3. Devolver contadores `{ created, updated, subjectsTouched }`.

### Migración de re-anclaje (filas mal ubicadas) — paso previo, una sola vez

Antes de la siembra additiva, corregir las filas existentes que están en el subject
equivocado. Para cada fila `basic_knowledge` cuyo `cycleId` NO corresponde al ciclo
de su `subject.course`:
- Buscar la asignatura-de-curso correcta: misma área, un curso cuyo `course.cycleId`
  = `basic_knowledge.cycleId`. Elegir determinísticamente el **primer** curso de ese
  ciclo (menor `course.order`).
- `UPDATE basic_knowledge SET subjectId = <curso correcto>` — las referencias
  (`criterion_basic_knowledge`, `rubric_criterion_basic_knowledge`,
  `work_basic_knowledge_assessments`) siguen a la fila por su id, sin cambios.
- La siembra additiva posterior creará las copias en el **segundo** curso del ciclo
  y en cualquier otro curso/área vacío.

Idempotencia del re-anclaje: una fila ya bien ubicada (cycle del subject == cycleId)
no se toca; re-ejecutar es no-op.

### Cobertura de datos (limitación conocida)

La siembra solo puede rellenar áreas que TIENEN fichero de datos. Los ficheros
`*-areas/` cubren un conjunto de áreas (Primaria: conocimiento-medio, ed-artística,
ed-física, inglés, lengua-castellana, matemáticas, valores-cívicos; análogo
Secundaria/Infantil). Las asignaturas de áreas SIN fichero de datos (p.ej. optativas,
religión, o áreas no incluidas) quedarán vacías — se `log`ea la lista al final. No se
inventan saberes; ampliar cobertura es un paso futuro (añadir más ficheros de datos).

## Contrato con Secretaría

`basic_knowledge` NO está en la lista de tablas del contrato con Secretaría
(`students, teachers, users, user_profiles, educational_levels, courses`). El
re-anclaje solo cambia `basic_knowledge.subjectId`; no toca `subjects`, `courses` ni
`educational_levels`. Aun así, el deploy corre `ultra-fast-rebuild.sh` que verifica el
contrato (no bloqueante). Sin impacto esperado en Secretaría.

## Manejo de errores / seguridad

- **Backup obligatorio** de la BD antes de ejecutar (patrón CLAUDE.md: `pg_dump | gzip`
  a `/opt/mw-panel/backups/`, verificado con `gunzip -t`).
- Todo dentro de una transacción por etapa (o por área) para poder abortar limpio.
- Idempotente de principio a fin: re-anclaje no-op si ya está bien; upsert por clave
  `(subjectId, code, cycleId)` no duplica.
- Fail-soft por área: un área con datos inconsistentes se `log`ea y se salta, sin
  abortar el resto.

## Verificación posterior

- Antes/después: `SELECT count(*) FILTER (WHERE saberes>0)` sobre las 100 asignaturas
  — debe subir de 29 a (29 + las asignaturas de áreas con datos).
- Coherencia ciclo↔curso: no debe quedar ninguna `basic_knowledge` cuyo `cycleId` ≠
  el ciclo de su `subject.course` (query de auditoría = 0 filas).
- Referencias intactas: `criterion_basic_knowledge`, `rubric_criterion_basic_knowledge`
  y `work_basic_knowledge_assessments` conservan el mismo count (el re-anclaje no borra).
- E2E: en un curso antes vacío (p.ej. 6º Primaria = Grupo 4), confirmar que su
  asignatura ya tiene el catálogo de saberes del TERCER ciclo, y que el etiquetado
  bulk+IA y la auto-evaluación ya funcionan ahí.

## Testing

- Test unitario del re-anclaje: una fila con cycle≠ciclo-del-subject se mueve al curso
  correcto; una ya coherente no se toca; idempotente.
- Test unitario del upsert: crea en los 2 cursos del ciclo; re-ejecutar no duplica
  (clave `(subjectId, code, cycleId)`).
- Verificación manual E2E en producción tras backup (arriba).

## Fuera de alcance

- No se añaden áreas nuevas de datos (solo se siembra lo que ya tiene fichero).
- No se cambia el modelo `subject-por-curso` ni el motor de auto-evaluación (resuelve
  por `subjectId`, que tras la siembra ya es correcto por curso — la opción "resolver
  por ciclo en código" se descartó a favor de datos por curso).
- No se re-tagea ni re-backfillea automáticamente como parte de la siembra; tras
  sembrar, los profesores etiquetan (bulk+IA) y un admin recalcula (backfill ya
  existente) donde haga falta.
