# Motor de auto-evaluación de saberes — Diseño

> Sub-proyecto 2 de 2 de "Evaluación automática de saberes" (ver memoria
> `project_saberes_auto_evaluacion_futuro.md`). Consume los enlaces
> criterio-de-rúbrica↔saberes construidos en el Sub-proyecto 1 (ya
> desplegado 2026-07-08).

## Motivación

Hoy los saberes de un trabajo se marcan siempre a mano en `WorkSaberDrawer`.
El usuario quiere que calificar el trabajo (nota numérica o rúbrica) ya
deje los saberes marcados automáticamente, sin paso manual aparte — pero
conservando la opción de corregir a mano cuando quiera, sin que una
recalificación automática posterior pise esa corrección.

## Estado actual (investigado)

- **El sistema de periodos/rollup YA funciona y no se toca.**
  `WorkBasicKnowledgeAssessment` (marca por trabajo+alumno+saber) resuelve
  su `evaluationPeriodId` por fecha vía
  `WorkBasicKnowledgeAssessmentService.resolvePeriodId`, y
  `recomputeBkaAggregate` (ya llamado dentro de `bulkUpsert`) recalcula
  automáticamente el agregado por periodo (`BasicKnowledgeAssessment`)
  como media redondeada (`rollUpCriterionState`) de todas las marcas de esa
  combinación alumno+saber+periodo. El motor nuevo solo necesita escribir
  en `WorkBasicKnowledgeAssessment` por el mismo camino que ya usa el
  marcado manual — todo lo demás ya funciona.
- **Dos mecanismos de etiquetado de saberes, complementarios:**
  (a) A nivel de TRABAJO completo, vía `criterionIds` (LOMLOE) →
  `CriterionBasicKnowledge` → saberes (ya desplegado, sub-proyecto
  "SaberesIA"). Sin desglose entre saberes.
  (b) A nivel de CADA CRITERIO DE RÚBRICA, vía `RubricCriterionBasicKnowledge`
  (Sub-proyecto 1). Solo existe en trabajos con rúbrica.
  Un mismo trabajo con rúbrica puede tener ambos a la vez.
- **Escala de la puntuación por criterio de rúbrica ya calificado**:
  `TaskRubricAssessmentCriterion.score` / `RubricAssessmentCriterion.score`
  es directamente `RubricLevel.scoreValue` del nivel elegido (NO un
  porcentaje) — confirmado leyendo `tasks.service.ts` (`gradeSubmissionWithRubric`)
  y `activities/services/rubrics.service.ts` (`createAssessment`), idéntico
  en ambos. El máximo posible es `Math.max(...rubric.levels.map(l => l.scoreValue))`
  (mismo cálculo ya usado en `rubrics.service.ts:713`), así que el % de un
  criterio concreto es `score / maxLevelScoreValue * 100`.
- **Umbral ya existente y reutilizable**: `NUMERIC_TO_STATE_THRESHOLDS =
  { inProgress: 50, achieved: 80 }` y `numericToStateValue(score0to100)` en
  `criterion-assessment/services/saber-rollup.util.ts` — se reutiliza tal
  cual, sin umbrales nuevos (decisión del usuario).
- **7 puntos de calificación a enganchar** (no 6 — la calificación de
  rúbrica para Actividades vive en un servicio distinto):
  1. `TasksService.gradeSubmission` (tarea numérica)
  2. `TasksService.gradeSubmissionWithRubric` (tarea con rúbrica)
  3. `TasksService.gradeExamStudent` (examen/Test-Yourself numérico)
  4. `TasksService.gradeExamStudentWithRubric` (examen con rúbrica)
  5. `ActivitiesService.assessStudent` (actividad individual, emoji/numérica)
  6. `ActivitiesService.bulkAssess` (actividad masiva)
  7. `RubricsService.createAssessment` (rúbrica de Actividades —
     `activities/services/rubrics.service.ts`, clase distinta de
     `ActivitiesService`)
- Los 4 métodos de Tareas y los 2 de Actividades (assessStudent/bulkAssess)
  YA tienen un hook fail-soft post-calificación (`deriveTaskCriteriaSafe`/
  `deriveActivityCriteriaSafe`, que a su vez llama a
  `CriterionRollupService.rollupForWork`) — el motor nuevo se engancha
  justo al lado de esas llamadas ya existentes. `RubricsService.createAssessment`
  NO tiene ningún hook equivalente hoy — cableado enteramente nuevo ahí.
- **Wiring de módulos ya resuelto sin fricción**: `TasksModule` y
  `ActivitiesModule` ya importan `CriterionAssessmentModule` (vía
  `forwardRef`, ya usado para `CriterionRollupService`/
  `WorkBasicKnowledgeAssessmentService`). El nuevo servicio se añade a
  `CriterionAssessmentModule` y queda automáticamente disponible en los 3
  servicios consumidores (`TasksService`, `ActivitiesService`,
  `RubricsService`, esta última vive dentro de `ActivitiesModule`) sin
  tocar ningún `imports:` adicional.
- **Verificado: sin ciclo al importar el módulo del Sub-proyecto 1.**
  `RubricCriterionKnowledgeModule` (`rubric-criterion-knowledge.module.ts`)
  solo importa `CriterionKnowledgeModule` — no importa
  `CriterionAssessmentModule` ni nada que lo importe transitivamente. Es
  seguro añadir `RubricCriterionKnowledgeModule` a los `imports:` de
  `CriterionAssessmentModule` para inyectar y reutilizar
  `RubricCriterionKnowledgeService.getConfirmedForCriterion` directamente
  (en vez de duplicar esa consulta con acceso a repositorio crudo).

## Decisiones (confirmadas con el usuario)

1. Umbrales: reutilizar 50%/80% ya existentes, tanto para el % global de
   respaldo como para el % de un criterio de rúbrica concreto.
2. Sin interruptor global — siempre activo; la corrección manual por
   saber (que nunca se sobreescribe) es la única forma de "desactivarlo".
3. Actividades de emoji: mapeo directo emoji→nivel (😊→Alcanzado,
   😐→En proceso, 😢→No alcanzado), sin pasar por un porcentaje intermedio.
4. Una marca manual nunca se sobreescribe por una recalificación
   automática posterior.
5. Precisión: el enlace granular por criterio de rúbrica manda para los
   saberes que cubre; el % global de todo el trabajo rellena únicamente
   los saberes etiquetados al trabajo completo que NO tengan cobertura
   granular — dando la cobertura automática más completa posible sin
   duplicar lógica.

## Arquitectura

### Migración: provenance en `work_basic_knowledge_assessments`

```sql
ALTER TABLE work_basic_knowledge_assessments
  ADD COLUMN IF NOT EXISTS source varchar(16) NOT NULL DEFAULT 'manual';
```

Aditiva, retrocompatible (todas las filas existentes vinieron del marcado
manual, así que `'manual'` por defecto es correcto para ellas).

### `WorkBasicKnowledgeAssessmentService` (existente, se modifica)

- `bulkUpsert` (ya existente, usado por `WorkSaberDrawer`/`workSaberService.bulk`):
  se le añade `row.source = 'manual';` explícito en el upsert — sin cambiar
  ninguna otra firma ni comportamiento visible.
- Nuevo método `autoUpsert(userId: string, role: string, dto: BulkWorkSaberDto):
  Promise<{ saved: number }>` (misma firma de contexto que `bulkUpsert(userId,
  role, dto)`, ya existente): mismo cuerpo que `bulkUpsert`, pero:
  - antes de escribir cada marca, si ya existe una fila con
    `source === 'manual'` para ese `(studentId, basicKnowledgeId, workId,
    evaluationPeriodId)`, se OMITE (no se toca, no cuenta como guardada).
  - las filas que sí escribe llevan `source: 'auto'`.
  - llama a `recomputeBkaAggregate` igual que `bulkUpsert` (el agregado por
    periodo ya combina correctamente marcas manuales y automáticas de
    distintos trabajos, sin cambios ahí).

### Nuevo servicio: `SaberAutoEvaluationService`

Vive en `criterion-assessment/services/saber-auto-evaluation.service.ts`,
registrado en `CriterionAssessmentModule` (mismo módulo que
`WorkBasicKnowledgeAssessmentService`/`CriterionRollupService`).
`CriterionAssessmentModule` añade `RubricCriterionKnowledgeModule` a sus
`imports:` (sin ciclo, verificado) para poder inyectar
`RubricCriterionKnowledgeService` en el nuevo servicio.

**Punto de entrada único, fail-soft** (nunca lanza — mismo patrón que
`deriveTaskCriteriaSafe`):

```typescript
async autoEvaluateForWork(params: {
  workId: string;
  workType: 'task' | 'activity';
  studentId: string;
  subjectAssignmentId: string;
  teacherId: string;
  referenceDate: Date;
  taskLevelCriterionIds: string[];      // criterionIds del propio trabajo (mecanismo a)
  overallPercentage: number | null;     // null si no aplica (p.ej. emoji con nivel ya resuelto)
  overallLevelValue?: 'NOT_ACHIEVED' | 'IN_PROGRESS' | 'ACHIEVED'; // para emoji, ya resuelto
  rubricCriteriaScores?: Array<{ criterionId: string; score: number }>; // solo si hay rúbrica
  maxLevelScoreValue?: number;          // solo si hay rúbrica (Math.max de rubric.levels.scoreValue)
}): Promise<void>
```

**Lógica interna:**
1. Resolver saberes del mecanismo (a): vía `CriterionBasicKnowledge`
   CONFIRMED de `taskLevelCriterionIds` → `coarseSaberIds` (Set).
2. Si hay `rubricCriteriaScores`: para cada `{criterionId, score}`, llamar
   a `rubricCriterionKnowledgeService.getConfirmedForCriterion(criterionId)`
   (Sub-proyecto 1, reutilizado tal cual — evita duplicar la consulta de
   `RubricCriterionBasicKnowledge` CONFIRMED). Para cada saber encontrado,
   calcular
   `pct = score / maxLevelScoreValue * 100` → `numericToStateValue(pct)` →
   acumular en `Map<basicKnowledgeId, number[]>` (un saber puede colgar de
   varios criterios). Estos saberes se QUITAN de `coarseSaberIds` (el dato
   granular manda).
3. Para cada saber en el mapa del paso 2 con más de un valor acumulado:
   combinar con `rollUpCriterionState` (reutilizado tal cual) → nivel
   final.
4. Para los saberes que queden en `coarseSaberIds` (sin cobertura
   granular) Y para TODOS los saberes de mecanismo (a) cuando no hay
   rúbrica en absoluto: aplicar `overallLevelValue` si se proporcionó
   (emoji), si no `numericToStateValue(overallPercentage)`.
5. Construir el array final de `{basicKnowledgeId, levelValue}` (unión de
   los pasos 3 y 4, sin duplicados — un saber nunca aparece dos veces
   gracias al paso 2 quitándolo de `coarseSaberIds`).
6. Si el array está vacío, no hacer nada (no llamar a `autoUpsert` sin
   marcas).
7. Llamar a `workBasicKnowledgeAssessmentService.autoUpsert({ workId,
   workType, studentId, marks: [...] })`.
8. Todo el método envuelto en try/catch, solo `logger.warn` en fallo,
   nunca relanza — el flujo de calificación del profesor nunca debe verse
   afectado por un fallo de este motor.

### Puntos de enganche (7)

Cada uno reúne los parámetros ya disponibles en ese momento y llama a
`autoEvaluateForWork` justo después (o en el lugar equivalente) de donde
ya se llama a `deriveTaskCriteriaSafe`/`deriveActivityCriteriaSafe`:

1. **`gradeSubmission`** (numérica): `overallPercentage = finalGrade /
   submission.task.maxPoints * 100`, sin `rubricCriteriaScores`.
2. **`gradeSubmissionWithRubric`**: `overallPercentage = basePercentage`
   (ya calculado en el método), `rubricCriteriaScores` desde las filas de
   `TaskRubricAssessmentCriterion` recién guardadas, `maxLevelScoreValue`
   de `rubric.levels`.
3. **`gradeExamStudent`**: igual que 1, resolviendo `task.maxPoints`
   desde el propio examen.
4. **`gradeExamStudentWithRubric`**: igual que 2.
5. **`assessStudent`** (actividad): si `valuationType === EMOJI`, resolver
   `overallLevelValue` (HAPPY→ACHIEVED, NEUTRAL→IN_PROGRESS, SAD→NOT_ACHIEVED),
   sin `overallPercentage`; si `SCORE`, `overallPercentage = value /
   activity.maxScore * 100`. Sin `rubricCriteriaScores` (esta vía no
   califica por rúbrica).
6. **`bulkAssess`**: igual que 5, por cada alumno del lote.
7. **`RubricsService.createAssessment`** (rúbrica de Actividades):
   `overallPercentage = scoreCalculation.percentage` (ya calculado),
   `rubricCriteriaScores` desde las filas de `RubricAssessmentCriterion`
   recién guardadas. Necesita inyectar `SaberAutoEvaluationService` en
   `RubricsService` (nueva dependencia, sin ciclo — `RubricsService` ya
   vive dentro de `ActivitiesModule`, que ya importa
   `CriterionAssessmentModule`).

## Manejo de errores

- Todo el motor es fail-soft de principio a fin — un fallo (BD, datos
  inconsistentes, etc.) se registra con `logger.warn` y no impide que la
  calificación del profesor se guarde con éxito.
- Si `resolvePeriodId` no encuentra trimestre para la fecha del trabajo
  (mismo caso ya existente para el marcado manual), `autoUpsert` no
  escribe nada — comportamiento ya idéntico al de `bulkUpsert` hoy.
- Si un saber no tiene NINGUNA cobertura (ni mecanismo a ni b), sencillamente
  no se le escribe marca — sigue disponible para marcado manual.

## Testing

- Tests unitarios de `SaberAutoEvaluationService.autoEvaluateForWork`:
  solo mecanismo (a) sin rúbrica; solo mecanismo (b) con rúbrica; ambos a
  la vez (b manda, a rellena huecos); mismo saber en 2 criterios de
  rúbrica (promedio vía `rollUpCriterionState`); emoji mapeado
  directamente; sin saberes en absoluto (no llama a `autoUpsert`).
- Tests de `WorkBasicKnowledgeAssessmentService.autoUpsert`: no
  sobreescribe una fila `source='manual'` existente; sí sobreescribe una
  fila `source='auto'` existente (recalificación); crea filas nuevas como
  `'auto'`; `bulkUpsert` (manual) sigue etiquetando `'manual'` como antes
  (test de no-regresión).
- Verificación manual end-to-end en producción (mismo patrón ya usado en
  sub-proyectos anteriores de esta sesión): calificar un trabajo real con
  saberes etiquetados y confirmar que aparecen marcados automáticamente en
  `WorkSaberDrawer` sin intervención manual; marcar uno a mano, recalificar
  el trabajo, confirmar que esa marca manual no cambia.

## Fuera de alcance

- No se toca el rollup por periodo/trimestre (`recomputeBkaAggregate`,
  `rollUpCriterionState`) — ya funciona correctamente.
- No se añade interruptor global de activación/desactivación.
- No se cambian los umbrales 50%/80% existentes.
- No se corrige el hueco preexistente de que `RubricsService.createAssessment`
  no tuviera ya un hook de derivación de criterios LOMLOE — solo se añade
  el hook NUEVO de saberes ahí; el hueco preexistente (si es real) queda
  fuera de este sub-proyecto.
