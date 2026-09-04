# Catálogo de saberes filtrado por curso (arregla ESO) — Diseño

> Cierra el hueco de ESO del sistema de saberes (ver
> `project_saberes_auto_evaluacion_futuro.md`). Implementación aprobada.

## Problema

En ESO todo el currículo (saberes, competencias, criterios) vive en UNA asignatura
canónica por área (`MAT-1ESO`), discriminado por `courseId`; las asignaturas-de-curso
reales a las que están asignados los grupos (`MAT-3ESO`…) están vacías. Los criterios
YA se resuelven bien (`ApplicableCriteriaService.getForAssignment` agrega por nombre de
asignatura y filtra por el curso/ciclo del grupo). Pero el CATÁLOGO de saberes
(`RubricCriterionKnowledgeService.listBasicKnowledgeForSubject(subjectId)` y la
sugerencia IA) va por un único `subjectId`, así que:
- Para ESO, el profesor debe elegir a mano la canónica y ve los saberes de los 4 cursos
  mezclados (ruido), en vez de solo los de su curso.

No está roto (se puede etiquetar), pero es un pulido necesario para que ESO rinda como
Primaria.

## Decisión (confirmada con el usuario)

Arreglo de código (NO migración de datos): que el catálogo de saberes y la sugerencia IA
agreguen por nombre de asignatura y filtren por el curso/ciclo del grupo del rubric,
replicando el patrón ya existente en `ApplicableCriteriaService`.

## Arquitectura

### Resolución de contexto de curso (nuevo helper en `RubricCriterionKnowledgeService`)

`resolveCourseContext(rubricId): Promise<{ courseIds: string[]; cycleIds: string[] }>`:
- `Rubric` (por `rubricId`) → `subjectAssignmentId` → `SubjectAssignment` con relaciones
  `classGroups.courses.cycle` → juntar `course.id` en `courseIds` y `course.cycle.id` en
  `cycleIds` (idéntico a `ApplicableCriteriaService`).
- Si no hay rubric, ni assignment, ni cursos → devuelve `{ courseIds: [], cycleIds: [] }`
  (sin contexto → fallback sin filtro).

Requiere añadir al `forFeature` del módulo `rubric-criterion-knowledge`: `Rubric`
(`../activities/entities/rubric.entity`), `SubjectAssignment`, `Subject`
(`../students/entities/...`). Son solo entidades (no providers) → sin riesgo de ciclo.

### Catálogo filtrado (`listBasicKnowledgeForSubject` ampliado)

Firma nueva: `listBasicKnowledgeForSubject(subjectId: string, rubricId?: string)`:
- Resuelve el `name` del `subjectId` recibido (la asignatura elegida en el picker).
- Encuentra todos los `subjects` con ese `name` (mismas variantes de área, como hace
  `ApplicableCriteriaService`).
- Si `rubricId` resuelve contexto de curso (`courseIds`/`cycleIds` no vacíos): devuelve
  los `basic_knowledge` de esos subjects filtrados por
  `(courseId ∈ courseIds) OR (cycleId ∈ cycleIds)`.
- Si NO hay contexto (rubric sin assignment, o sin rubricId): comportamiento actual —
  solo los saberes del `subjectId` recibido (fallback para rúbricas plantilla).
- Dedup por `id`, orden por `order`.

Efecto: ESO (canónica con 175) → filtra a los ~60 del curso del grupo. Primaria (subject
por curso ya con solo su ciclo tras el reseed) → el filtro por su propio ciclo es no-op,
mismo resultado que hoy.

### Sugerencia IA filtrada

`suggestForCriterion` y `suggestForRubric` toman su pool de candidatos hoy de
`bkRepo.find({ where: { subjectId } })`. Se cambia para que el pool sea el MISMO catálogo
filtrado por curso (reutilizar el helper del catálogo). Así la IA solo sugiere saberes del
curso correcto. `suggestForRubric` ya tiene `rubricId`; `suggestForCriterion` recibe el
`rubricId` desde el endpoint bulk (`suggest-all`) para poder filtrar.

### Frontend

El modal bulk+IA (`RubricBulkSaberSuggestModal`) YA tiene `rubricId`. Cambios mínimos:
- La llamada al catálogo (`GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge`)
  pasa a incluir `?rubricId=<id>` para que el backend filtre por curso.
- La sugerencia (`POST rubrics/:rubricId/suggest-all`) ya lleva rubricId — sin cambio de
  firma, solo el backend filtra internamente.
- El panel por-criterio de Sub-proyecto 1 (`RubricCriterionSaberTaggingPanel`) también
  consume el catálogo; se le pasa `rubricId` igual (opcional; si no lo tiene, fallback).

## Manejo de errores

- `resolveCourseContext` es fail-soft: cualquier fallo (rubric no encontrado, sin
  assignment) → `{ courseIds: [], cycleIds: [] }` → fallback sin filtro. Nunca lanza.
- El catálogo sin contexto conserva el comportamiento actual exacto (retrocompatible).

## Testing

- Unit `resolveCourseContext`: resuelve courseIds/cycleIds de los classGroups.courses;
  devuelve vacíos si no hay assignment/cursos.
- Unit `listBasicKnowledgeForSubject`: con contexto de curso filtra por courseId/cycleId
  y agrega por nombre; sin contexto devuelve solo el subject pedido (fallback).
- E2E producción: en un rubric de un grupo real de 3º ESO, el catálogo/sugerencia
  devuelven solo los ~60 saberes de 3º ESO (no los 175 de los 4 cursos); en un rubric de
  Primaria, el resultado no cambia respecto a hoy (no-regresión).

## Fuera de alcance

- No se migran datos de ESO (el contenido se queda en la canónica; se filtra en lectura).
- No se toca `ApplicableCriteriaService` (ya funciona).
- No se re-asignan grupos de ESO a otra asignatura.
