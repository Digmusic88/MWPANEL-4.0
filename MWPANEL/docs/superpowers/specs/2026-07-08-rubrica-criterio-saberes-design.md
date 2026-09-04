# Enlazar criterios de rúbrica con saberes — Diseño

> Sub-proyecto 1 de 2 de "Evaluación automática de saberes" (ver memoria
> `project_saberes_auto_evaluacion_futuro.md`). Este sub-proyecto SOLO
> construye el enlace criterio-de-rúbrica↔saberes y su UI de tagueo; el
> motor de auto-evaluación que lo consumirá es el Sub-proyecto 2, aparte.

## Motivación

El usuario propuso, al hablar de evaluación automática de saberes a partir
de la nota obtenida: enlazar cada SECCIÓN/criterio de una rúbrica
(`RubricCriterion`) con saberes básicos, análogo al enlace que ya existe
entre criterios LOMLOE (`EvaluationCriterion`) y saberes
(`CriterionBasicKnowledge`). Esto permite granularidad real: al calificar
una rúbrica ya se guarda una puntuación POR CRITERIO
(`TaskRubricAssessmentCriterion`/`RubricAssessmentCriterion`, confirmado
en el código), así que con este enlace el Sub-proyecto 2 podrá derivar el
nivel de CADA saber de la puntuación de SU criterio concreto, en vez de
un único número para todo el trabajo.

## Estado actual (investigado)

- `RubricCriterion` (`backend/.../activities/entities/rubric-criterion.entity.ts`)
  no tiene hoy ningún enlace a saberes — solo un `competencyId` opcional a
  `Competency` (precedente de patrón: FK opcional en el propio criterio,
  aunque ahí es 1:1; aquí hace falta N:M porque un criterio puede cubrir
  varios saberes, como ya ocurre con `EvaluationCriterion`).
- Precedente exacto a mirror: `CriterionBasicKnowledge`
  (`backend/.../criterion-knowledge/entities/criterion-basic-knowledge.entity.ts`)
  — enlace N:M con `status` (`SUGGESTED`/`CONFIRMED`/`REJECTED`), `source`
  (`AI`/`MANUAL`), `confidence`, `createdBy`. Mismo patrón se replica aquí
  para `RubricCriterion`↔`BasicKnowledge`.
- `Rubric.subjectAssignmentId` es NULABLE — una rúbrica puede ser plantilla
  reutilizable (`isTemplate`) sin asignatura fija, compartida entre varias
  (`sharedWith`). `BasicKnowledge.subjectId` SÍ es una asignatura fija
  siempre. Por eso el tagueo necesita un selector de asignatura propio
  (decisión ya tomada con el usuario: mostrarlo siempre, precargado con la
  de la rúbrica si la tiene, editable en cualquier caso) — usa
  `GET /subjects` (ya existente) para poblar el desplegable.
- `POST /criterion-knowledge/work-tagging/suggest` ya reutiliza
  `aiSuggestionService.suggestSaberesForText(text, candidates)` — función
  de bajo nivel agnóstica de a qué se está tagueando, solo necesita
  `candidates: BasicKnowledge[]`. Se reutiliza IGUAL aquí, con candidatos =
  TODOS los saberes de la asignatura elegida (no solo los ya confirmados
  en otros criterios, ya que aquí no hay ningún trabajo de referencia del
  que partir).
- **Limitación real de `RubricEditor.tsx` que condiciona el diseño de la
  UI**: los criterios se gestionan en un array de estado LOCAL
  (`Array<Omit<RubricCriterion, 'id'|'isActive'>>>`) que NUNCA lleva el
  `id` real, ni siquiera al editar una rúbrica ya guardada (`useEffect` en
  la línea ~171 mapea explícitamente solo `{name, description, order,
  weight}`, descartando el `id`). Por tanto, el botón "Saberes" de un
  criterio solo puede funcionar sobre criterios que YA EXISTEN en BD —
  mismo patrón ya usado para "Etiquetar criterios" en trabajos (solo
  funciona sobre un trabajo ya creado, no durante su creación). Aquí el
  `id` real se obtiene indexando `editingRubric.criteria[index].id`
  (mismo índice que la fila local, ya que el editor no permite reordenar
  criterios ni insertar en medio — solo añadir al final vía
  `criteriaCount`). Filas añadidas en la sesión de edición actual (más
  allá de `editingRubric.criteria.length`) no tienen `id` real todavía —
  el botón "Saberes" no se muestra para ellas hasta guardar y reabrir.

## Decisiones (confirmadas con el usuario)

1. El selector de asignatura al tagear SIEMPRE se muestra (precargado con
   la de la rúbrica si tiene una, editable de todos modos).
2. Se incluye sugerencia por IA desde el principio (no solo manual).

## Arquitectura

### Backend — nuevo módulo `rubric-criterion-knowledge`

**Migración** (SQL idempotente directo, `backend/src/database/migrations-sql/2026-07-08-rubric-criterion-basic-knowledge.sql`, siguiendo el patrón exacto ya usado en `2026-07-05-work-basic-knowledge-assessments.sql` — varchar en vez de ENUM de Postgres para status/source, consistente con el resto de tablas de saberes de esta misma familia):

```sql
CREATE TABLE IF NOT EXISTS rubric_criterion_basic_knowledge (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "rubricCriterionId" uuid NOT NULL REFERENCES rubric_criteria(id) ON DELETE CASCADE,
  "basicKnowledgeId" uuid NOT NULL REFERENCES basic_knowledge(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'suggested',
  source varchar(16) NOT NULL DEFAULT 'ai',
  confidence numeric(4,3),
  "createdBy" uuid,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_rcbk_criterion_saber"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId", "basicKnowledgeId");
CREATE INDEX IF NOT EXISTS "IDX_rcbk_criterion"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId");

INSERT INTO migrations (timestamp, name)
SELECT 1752000000000, 'CreateRubricCriterionBasicKnowledge1752000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'CreateRubricCriterionBasicKnowledge1752000000000');
```

**Entidad** `backend/src/modules/rubric-criterion-knowledge/entities/rubric-criterion-basic-knowledge.entity.ts` — mismo shape que `CriterionBasicKnowledge` (mismos enums `RubricCriterionKnowledgeStatus`/`RubricCriterionKnowledgeSource`, valores idénticos), pero con `rubricCriterionId`→`RubricCriterion` y `basicKnowledgeId`→`BasicKnowledge`.

**Servicio** `RubricCriterionKnowledgeService`:
- `getConfirmedForCriterion(rubricCriterionId): Promise<BasicKnowledge[]>` — saberes con `status='confirmed'` para ese criterio.
- `replaceLinks(rubricCriterionId, basicKnowledgeIds: string[], userId): Promise<void>` — borra los enlaces `CONFIRMED`/`MANUAL` que ya no estén en la lista nueva, y hace upsert (`status='confirmed'`, `source='manual'`) de los de la lista — mismo patrón "reemplazar conjunto completo" que `criterionIds` en tasks/activities.
- `suggestForCriterion(rubricCriterionId, subjectId, description): Promise<{suggestions: any[]}>` — obtiene TODOS los `BasicKnowledge` de `subjectId` como candidatos, llama a `aiSuggestionService.suggestSaberesForText(description || '', candidates)` (reutilizado, sin cambios), devuelve el mismo shape `{basicKnowledgeId, code, name, confidence}[]` (sin `criterionIds`, ya que aquí no hace falta — el "criterio" YA es el que se está tagueando, a diferencia de `work-tagging/suggest` que sí necesita devolver a qué criterios LOMLOE mapea cada saber sugerido).

**Controlador** `RubricCriterionKnowledgeController` (`@Controller('rubric-criterion-knowledge')`, `@Roles(UserRole.TEACHER, UserRole.ADMIN)`):
- `GET /rubric-criterion-knowledge/:criterionId` → `getConfirmedForCriterion`.
- `PATCH /rubric-criterion-knowledge/:criterionId` body `{basicKnowledgeIds: string[]}` → `replaceLinks`.
- `POST /rubric-criterion-knowledge/:criterionId/suggest` body `{subjectId: string, description?: string}` → `suggestForCriterion`.
- `GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge` → lista simple de `BasicKnowledge` (`{id, code, title}[]`) para poblar el `Select` manual y refrescar candidatos al cambiar de asignatura en el panel.

**Módulo**: importa `TypeOrmModule.forFeature([RubricCriterionBasicKnowledge, RubricCriterion, BasicKnowledge])`, y el `AiSuggestionService` ya existente — se importa `CriterionKnowledgeModule` (que ya exporta `AiSuggestionService`) en vez de duplicar esa clase.

### Frontend

**Nuevo componente** `frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx` — mismo patrón visual que `SaberTaggingPanel.tsx` (manual `Select mode="multiple"` + botón "Sugerir con IA"), pero:
- Props: `{rubricCriterionId: string; defaultSubjectId?: string; criterionDescription?: string}`.
- Selector de asignatura propio (`Select` poblado desde `GET /subjects`, valor inicial `defaultSubjectId`).
- Al cambiar de asignatura, recarga la lista de saberes candidatos (`GET` de saberes por asignatura — usa el repositorio de `BasicKnowledge` filtrado por `subjectId`, expuesto vía un endpoint sencillo nuevo en el mismo controlador: `GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge`).
- Guardar → `PATCH /rubric-criterion-knowledge/:criterionId`.
- Sugerir con IA → `POST /rubric-criterion-knowledge/:criterionId/suggest` con `{subjectId, description: criterionDescription}`.

**`RubricEditor.tsx`**: nuevo botón "Saberes" en cada `Card` de criterio (~línea 500), visible solo cuando `editingRubric && index < editingRubric.criteria.length` (criterio ya guardado, ver limitación arriba). Abre un `Modal` con `RubricCriterionSaberTaggingPanel`, pasando `rubricCriterionId={editingRubric.criteria[index].id}`, `defaultSubjectId` derivado de `editingRubric.subjectAssignmentId` (si existe, resuelto a su `subject.id`), `criterionDescription={criterion.description}`.

## Manejo de errores

- Fallo al cargar saberes candidatos de una asignatura: `Select` se queda
  vacío con mensaje de error, sin bloquear el resto del panel.
- Fallo de IA: igual que en `SaberTaggingPanel` — `message.error`, el
  profesor puede seguir tagueando a mano.
- Sin asignatura elegida: el botón "Sugerir con IA" y el propio `Select`
  de saberes quedan deshabilitados hasta elegir una (no tiene sentido
  listar saberes sin saber de qué asignatura).

## Testing

- Backend: tests unitarios del servicio (`replaceLinks` reemplaza el
  conjunto completo sin duplicar filas; `suggestForCriterion` con
  candidatos vacíos devuelve `suggestions: []` sin llamar a la IA).
- Frontend: test del nuevo componente (carga inicial, guardar, sugerir
  con IA con/sin asignatura elegida) y test de `RubricEditor.tsx`
  confirmando que el botón "Saberes" NO aparece para una rúbrica nueva
  sin guardar, y SÍ aparece para una fila ya existente al editar.

## Fuera de alcance

- El motor de auto-evaluación que use estos enlaces para escribir
  `WorkBasicKnowledgeAssessment` automáticamente — eso es el Sub-proyecto
  2, spec y plan aparte.
- No se toca `criterion-knowledge` (módulo LOMLOE↔saberes) ni ninguno de
  sus ficheros.
- No se añade tagueo de saberes a rúbricas nuevas sin guardar todavía
  (limitación conocida y aceptada, ver arriba).
