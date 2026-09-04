# Backfill retroactivo del motor de auto-evaluación de saberes — Diseño

> Ampliación del Sub-proyecto 2 de "Evaluación automática de saberes"
> (ver memoria `project_saberes_auto_evaluacion_futuro.md`). El motor
> (`SaberAutoEvaluationService.autoEvaluateForWork`) se desplegó 2026-07-08
> pero solo se dispara AL CALIFICAR, así que ninguna calificación anterior a
> hoy tiene saberes/criterios derivados. Este backfill los rellena.

## Motivación

El motor está enganchado en 7 puntos de calificación (TasksService ×4,
ActivitiesService ×2, RubricsService.createAssessment ×1). Solo escribe
saberes cuando el profesor calcula/recalcula una nota. Todas las
calificaciones ya presentes en producción (algunas de hace 9 meses) nunca
lo dispararon: `WorkSaberDrawer` sale en "No" para todos los saberes y
"Evaluación por criterios" sale en blanco, aunque las notas existen. El
usuario pidió un backfill completo para poblarlos retroactivamente.

## Alcance (confirmado con el usuario)

- Todo el colegio de una vez, sin parámetro de asignatura/curso. Volumen
  real hoy: ~118 filas ya calificadas en total (18 entregas de tarea
  numérica, 9 tareas con rúbrica, 87 exam_grades, 4 actividades, 0
  actividades con rúbrica) — trivial para procesar síncrono en una sola
  petición.
- Disparo: endpoint admin `POST /work-basic-knowledge-assessment/backfill`
  (`@Roles(ADMIN)`), mismo patrón ya usado esta sesión para otros backfills
  (gradebook-structure). Repetible y seguro de re-ejecutar.

## Arquitectura

### Nuevo `SaberBackfillService`

Vive en `criterion-assessment/services/saber-backfill.service.ts`,
registrado en `CriterionAssessmentModule` (mismo módulo que
`SaberAutoEvaluationService`). Un único método público:

```typescript
async backfillAll(): Promise<{ processed: number; skipped: number; errors: number }>
```

No contiene NINGUNA lógica de negocio de auto-evaluación nueva: reúne los
parámetros de cada calificación ya existente y llama al MISMO
`SaberAutoEvaluationService.autoEvaluateForWork(...)` que usan los hooks en
vivo, seguido de la MISMA derivación de criterios que hacen los hooks. Es un
"reproductor" del motor ya probado sobre datos históricos.

### Fuentes recorridas (3 formas reales de dato)

1. **Tareas** — por cada `TaskSubmission` con `isGraded = true`:
   - Buscar si existe un `TaskRubricAssessment` para esa submission. Si
     existe → rama rúbrica: `rubricCriteriaScores` desde
     `TaskRubricAssessmentCriterion` (`{criterionId, score}`),
     `maxLevelScoreValue` = `Math.max(...rubric.levels.map(l => l.scoreValue))`,
     `overallPercentage` = `assessment.percentage`.
   - Si no existe → rama numérica: `overallPercentage = finalGrade /
     task.maxPoints * 100`, sin `rubricCriteriaScores`.
   - `workId = task.id`, `workType = 'task'`, `studentId = submission.studentId`.

2. **Exámenes / Test Yourself** — por cada fila de `exam_grades` (SQL
   directo, como ya hacen los métodos `gradeExam*`):
   - Si hay filas en `exam_grade_rubric_scores` para ese `exam_grade.id` →
     rama rúbrica: `rubricCriteriaScores` desde esas filas
     (`{criterionId: criterion_id, score: points}`), `maxLevelScoreValue` =
     max de `rubric_levels.scoreValue` de la rúbrica de la tarea,
     `overallPercentage = numeric_grade` (ya 0-100).
   - Si no → rama numérica/emoji: `overallPercentage = numeric_grade` (el
     mapeo de emoji ya se guardó normalizado a 0-100 al calificar, así que
     los umbrales 50/80 producen el nivel equivalente — mismo comportamiento
     que el hook en vivo de `gradeExamStudent`).
   - `workId = task_id`, `workType = 'task'`, `studentId = student_id`.

3. **Actividades** — por cada `ActivityAssessment` con `isAssessed = true`:
   - Rama numérica/emoji vía el mismo criterio que
     `ActivitiesService.autoEvaluateSaberesSafe`: si la actividad es EMOJI →
     `overallLevelValue` directo (HAPPY→ACHIEVED, NEUTRAL→IN_PROGRESS,
     SAD→NOT_ACHIEVED); si SCORE → `overallPercentage = value/maxScore*100`.
   - Actividades con rúbrica (`RubricAssessment`): hoy hay 0 en producción,
     pero se recorre igual por corrección — `rubricCriteriaScores` desde
     `RubricAssessmentCriterion`, `maxLevelScoreValue` de los niveles de la
     rúbrica, `overallPercentage = assessment.percentage`.
   - `workId = activityId`, `workType = 'activity'`, `studentId`.

Tras cada llamada a `autoEvaluateForWork`, disparar la derivación de
criterios LOMLOE (vía `CriterionRollupService.rollupForWork` con los
`criterionIds` del trabajo), en ese orden (saberes primero, criterios
después — igual que los hooks en vivo tras el fix de orden).

### Contadores

- `processed`: filas por las que se llamó a `autoEvaluateForWork` sin lanzar.
- `skipped`: filas saltadas por dato incompleto no recuperable (p.ej. tarea
  sin `maxPoints`, submission sin `studentId`).
- `errors`: filas que lanzaron una excepción (capturada, ver abajo).

## Manejo de errores

- Cada fila se procesa en su propio `try/catch`: una fila histórica mala
  (relación rota, dato corrupto de hace meses) incrementa `errors` y se
  registra con `logger.warn`, pero NUNCA aborta el recorrido completo.
- El propio `autoEvaluateForWork` ya es fail-soft internamente; este
  try/catch por fila es defensa adicional para la fase de reunir parámetros.
- Idempotencia: seguro de re-ejecutar tantas veces como haga falta.
  `autoUpsert` nunca pisa una marca `source='manual'`, y recalcula el
  agregado por periodo cada vez, así que re-ejecutar solo refresca las
  marcas `auto` a partir de las notas actuales.

## Testing

- Test unitario de `SaberBackfillService.backfillAll` con repos mockeados:
  una tarea numérica → llama a `autoEvaluateForWork` con `overallPercentage`
  correcto; una tarea con rúbrica → con `rubricCriteriaScores`; una fila que
  lanza → incrementa `errors` y NO aborta el resto; cuenta `processed`
  correctamente.
- Verificación E2E en producción: ejecutar el endpoint una vez, confirmar
  `{processed}` > 0 acorde al volumen, y comprobar en la BD que un alumno
  real ya calificado (p.ej. el de 82,5% en "Lengua tema 1") pasa a tener
  filas en `work_basic_knowledge_assessments` (source=auto) y
  `criterion_assessments` (source=derived_saber). Re-ejecutar una segunda
  vez y confirmar que es idempotente (no duplica, no pisa manuales).

## Fuera de alcance

- No se toca el motor `SaberAutoEvaluationService` ni ninguno de los 7
  hooks en vivo — ya están desplegados y probados.
- No hay parámetro de filtrado por asignatura/curso (volumen trivial).
- No hay cola/procesamiento en background ni barra de progreso — la
  ejecución síncrona de ~118 filas termina en segundos.
