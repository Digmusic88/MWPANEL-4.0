# Etiquetado ágil de saberes por sección de rúbrica (bulk + IA) — Diseño

> Amplía el Sub-proyecto 1 de "Evaluación automática de saberes" (enlace
> criterio-de-rúbrica↔saberes, desplegado 2026-07-08). Ver memoria
> `project_saberes_auto_evaluacion_futuro.md`.

## Motivación

El motor de auto-evaluación ya deriva saberes por sección de rúbrica cuando
existen los enlaces `rubric_criterion_basic_knowledge`. Pero esa tabla está
VACÍA en toda la plataforma (0 filas): etiquetar hoy exige abrir cada rúbrica
→ clicar "Saberes" en cada uno de sus 5+ criterios → sugerir/confirmar uno a
uno. Es tan tedioso que nadie lo ha rellenado, y por eso el profesor ve todos
los saberes con la nota global uniforme en vez de granular por sección. Este
proyecto hace ese etiquetado ágil: sugerir con IA todas las secciones de una
rúbrica de golpe y confirmarlas en una sola vista.

## Estado ya existente (Sub-proyecto 1 — se REUTILIZA, no se reconstruye)

- Backend `rubric-criterion-knowledge` (`@Controller('rubric-criterion-knowledge')`):
  `GET subjects/:subjectId/basic-knowledge` (catálogo de saberes de la
  asignatura), `GET :criterionId` (saberes enlazados a un criterio),
  `PUT :criterionId` → `replaceLinks(criterionId, basicKnowledgeIds, userId)`,
  `POST :criterionId/suggest` → `suggestForCriterion(subjectId, description)`.
- `suggestForCriterion(subjectId, description)` devuelve
  `{ suggestions: { basicKnowledgeId, code?, name, confidence }[] }` usando
  `AiSuggestionService.suggestSaberesForText` (llamada OpenRouter, timeout 20s).
- Frontend `RubricCriterionSaberTaggingPanel.tsx` (panel de UN criterio) y el
  botón "Saberes" por fila en `RubricEditor.tsx`.
- Endpoint de backfill ya construido hoy:
  `POST /work-basic-knowledge-assessment/backfill` (`@Roles ADMIN`).

## Decisiones (confirmadas con el usuario)

1. El botón "Sugerir saberes de todas las secciones con IA" vive en el editor
   de rúbrica (rúbrica ya guardada), y abre una vista de revisión de TODAS las
   secciones a la vez.
2. La IA solo sugiere; nada se guarda hasta que el profesor pulsa "Guardar".
   Puede editar cada sección (quitar/añadir saberes) antes de guardar.
3. Tras guardar, un botón "Recalcular saberes de calificaciones existentes"
   re-ejecuta el backfill (control explícito, no automático).
4. Un solo selector de asignatura arriba para toda la rúbrica (todas las
   secciones comparten la asignatura). Por defecto, la asignatura de la
   `subjectAssignment` de la rúbrica si la tiene; editable.

## Arquitectura

### Backend: 2 endpoints nuevos en `RubricCriterionKnowledgeController`

**A) Sugerencia bulk (paralela):**
```
POST /rubric-criterion-knowledge/rubrics/:rubricId/suggest-all
Body: { subjectId: string }
@Roles(TEACHER, ADMIN)
```
Servicio `suggestForRubric(rubricId, subjectId)`:
- Carga la rúbrica con `relations: ['criteria']`.
- Para cada criterio, en **paralelo** (`Promise.all`), llama al ya existente
  `suggestForCriterion(subjectId, criterion.name)`. Paralelo es obligatorio:
  cada llamada IA tarda hasta ~20s y nginx corta a 60s; secuencial con 5
  criterios daría 504. En paralelo, toda la rúbrica se resuelve en ~20s.
- Además, para cada criterio devuelve los saberes YA enlazados
  (`getConfirmedForCriterion(criterion.id)`), para pre-cargar la vista.
- Devuelve:
  ```
  { criteria: [ {
      rubricCriterionId: string, name: string,
      alreadyLinked: { id, code, title }[],
      suggestions: { basicKnowledgeId, code?, name, confidence }[],
  } ] }
  ```
- Fail-soft por criterio: si la IA falla para un criterio (timeout, etc.),
  ese criterio vuelve con `suggestions: []` (y sus `alreadyLinked` intactos),
  sin abortar el resto. La vista lo muestra sin sugerencias, editable a mano.

**B) Guardado bulk:**
```
PUT /rubric-criterion-knowledge/rubrics/:rubricId
Body: { links: { rubricCriterionId: string, basicKnowledgeIds: string[] }[] }
@Roles(TEACHER, ADMIN)
```
Servicio `replaceLinksForRubric(rubricId, links, userId)`: por cada entrada,
llama al ya existente `replaceLinks(rubricCriterionId, basicKnowledgeIds,
userId)`. Devuelve `{ saved: number }` (nº de secciones actualizadas).

**Re-backfill:** NO se añade backend nuevo — se reutiliza
`POST /work-basic-knowledge-assessment/backfill` (`@Roles ADMIN`).

DTOs nuevos en `dto/rubric-criterion-knowledge.dto.ts`:
`SuggestRubricDto { subjectId: string }`,
`ReplaceRubricLinksDto { links: { rubricCriterionId: string; basicKnowledgeIds: string[] }[] }`.

Ordenación de rutas: las nuevas rutas `rubrics/:rubricId/...` (2-3 segmentos)
no colisionan con `:criterionId` / `:criterionId/suggest` (1-2 segmentos con
otra forma) — de todos modos se declaran ANTES de las rutas `:criterionId`
por defensa (patrón ya usado en este controller).

### Frontend

**Botón a nivel de rúbrica** en `RubricEditor.tsx`: junto a la cabecera del
editor (solo con rúbrica ya guardada, misma condición que el botón "Saberes"
por criterio ya existente), un botón "Sugerir saberes de todas las secciones
con IA" que abre el nuevo modal.

**Nuevo componente `RubricBulkSaberSuggestModal.tsx`:**
- Props: `rubricId`, `criteria: { id, name }[]` (del editor),
  `defaultSubjectId?` (de la subjectAssignment de la rúbrica si la tiene),
  `open`, `onClose`, `onSaved()`.
- Un `Select` de asignatura arriba (carga asignaturas del profesor, mismo
  patrón que `RubricCriterionSaberTaggingPanel`), prefijado con
  `defaultSubjectId`. Cambiar de asignatura recarga el catálogo de saberes y
  limpia sugerencias (mismo cuidado `useRef` que Sub-proyecto 1 para no
  limpiar en el mount inicial).
- Botón "Sugerir con IA" → `POST rubrics/:rubricId/suggest-all { subjectId }`
  (con spinner; puede tardar ~20s). Al volver, por cada sección muestra un
  bloque: nombre del criterio + un multi-select de saberes (catálogo de la
  asignatura), con valor inicial = unión de `alreadyLinked` + `suggestions`
  (las sugerencias marcadas como tal, editables). El profesor quita/añade.
- "Guardar todo" → `PUT rubrics/:rubricId { links }` con el estado final de
  cada sección. Al éxito: `message.success`, y se revela un botón/alerta
  "Recalcular saberes de calificaciones existentes" que llama al endpoint de
  backfill (solo visible/activo para admin; para profesor, un texto
  informando de que el admin debe recalcular). `onSaved()` refresca el editor.
- Reutiliza el servicio frontend de Sub-proyecto 1 para el catálogo de
  saberes y añade 2 métodos: `suggestAll(rubricId, subjectId)` y
  `replaceLinksForRubric(rubricId, links)`.

## Manejo de errores

- Sugerencia bulk: fail-soft por criterio (un criterio sin IA no rompe la
  vista); si la asignatura no tiene saberes, todas las secciones vuelven con
  `suggestions: []` y el profesor etiqueta a mano.
- Guardado: `replaceLinks` ya es idempotente (reemplaza el set completo del
  criterio); re-guardar es seguro.
- Re-backfill: ya idempotente (nunca pisa `source='manual'`), seguro
  re-ejecutar.

## Testing

- Backend: test de `suggestForRubric` (mockeando `suggestForCriterion`):
  agrega N criterios en paralelo; un criterio cuya IA lanza vuelve con
  `suggestions: []` sin abortar; incluye `alreadyLinked`. Test de
  `replaceLinksForRubric`: llama a `replaceLinks` una vez por entrada y
  cuenta `saved`.
- Frontend: test del modal — "Sugerir con IA" puebla las secciones; editar y
  "Guardar todo" envía el `links` correcto; el botón de recalcular aparece
  tras guardar.
- Verificación E2E en producción: en una rúbrica real ya calificada (p.ej.
  "Lengua tema 1"), sugerir todas las secciones con IA, ajustar, guardar,
  recalcular, y confirmar en BD que `rubric_criterion_basic_knowledge` deja de
  estar vacía y que los saberes de un alumno pasan a diferenciarse por sección
  (no todos iguales).

## Fuera de alcance

- No se toca el motor de auto-evaluación ni el backfill (ya desplegados).
- No se reconstruye el panel por-criterio de Sub-proyecto 1 (sigue disponible
  para ajustes finos de una sola sección).
- No se añade re-backfill automático al guardar (decisión: botón explícito).
- No se cambia que las rúbricas puedan o no estar atadas a una asignatura —
  se mantiene el selector de asignatura como en Sub-proyecto 1.
