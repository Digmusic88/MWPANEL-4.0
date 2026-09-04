# Etiquetado de saberes con sugerencia de IA — Diseño

> Continuación del roadmap del Cuaderno del Profesor (ver `project_cuaderno_roadmap_pendiente.md`).
> Petición del usuario (2026-07-08): permitir etiquetar/re-etiquetar saberes de un trabajo
> "en general" (no solo desde la celda de un alumno concreto), y que esa sugerencia se
> pueda hacer con ayuda de IA — leyendo la rúbrica cuando el trabajo es de tipo rúbrica, y
> usando una descripción del trabajo (válida para cualquier tipo de valoración: rúbrica,
> numérica, emoji).

## Estado actual (investigado)

- `POST /criterion-knowledge/work-tagging/suggest` (`criterion-knowledge.controller.ts:78`)
  ya acepta `{ subjectAssignmentId, description?, rubricText? }`, concatena
  `[description, rubricText].filter(Boolean).join('\n\n')` y llama a
  `criterionKnowledgeService.suggestSaberesForWork(subjectAssignmentId, text)`, que a su vez
  llama a `aiSuggestionService.suggestSaberesForText(text, candidates)`. No hay tratamiento
  especial de "texto de rúbrica" — es simplemente texto libre que se manda al LLM (u a un
  fallback léxico si no hay API key). **No se necesita ningún cambio de backend.**
- `CreateWorkModal.tsx`'s `runAiAnalyze` ya llama a este endpoint, pero **solo envía
  `description`**, nunca `rubricText`, aunque el trabajo sea de tipo rúbrica.
- `WorkSaberDrawer.tsx` ya tiene una función de etiquetado manual (`openTagging`/
  `saveTagging`, `PATCH /tasks/:id` o `/activities/:id` con `{criterionIds}`) — esto
  **ya es a nivel de trabajo, no de alumno** — pero su único punto de entrada es la
  celda de saberes de un alumno concreto en la rejilla del cuaderno, y no tiene ningún
  asistente de IA.
- `TrabajosTab.tsx` (pestaña "Trabajos" del Cuaderno) no tiene ningún botón de gestión
  de saberes en sus acciones de fila.
- `ActivitiesPage.tsx` (página separada `/teacher/activities`) tampoco tiene ningún
  botón de gestión de saberes en sus acciones de fila (~línea 700-755).
- `useTaskRubrics().getRubric(rubricId)` ya devuelve un objeto `Rubric` con
  `{id, name, description, maxScore, criteria: {id,name,description,weight,order}[],
  levels, cells}` — suficiente para construir un texto descriptivo de la rúbrica.
- La entidad `Activity` (backend) tiene una columna escalar `subjectAssignmentId`
  (`activity.entity.ts:159`) que TypeORM serializa junto con la relación — está
  disponible en toda respuesta de `/activities` aunque la interfaz `Activity` del
  frontend (`ActivitiesPage.tsx:65`) no la declare todavía.

## Decisiones (confirmadas con el usuario)

1. El acceso general (no ligado a un alumno) vive como un nuevo botón de acción
   **"Saberes"** en la fila de `TrabajosTab.tsx` y, por petición explícita del usuario,
   también en la fila de acciones de `ActivitiesPage.tsx`.
2. Se reutiliza el campo "Descripción" ya existente del trabajo/actividad para
   alimentar la IA — no se crea un campo nuevo.
3. Cuando el trabajo es de tipo rúbrica, el contenido de la rúbrica se incluye
   automáticamente en la sugerencia de IA (sin checkbox ni paso extra).
4. Alcance: tanto Tareas (`tasks`) como Actividades (`activities`) quedan cubiertas.
5. Cero cambios de backend.

## Arquitectura — extraer y reutilizar

### Nuevo util: `frontend/src/utils/rubricText.ts`

```typescript
import { Rubric } from '../hooks/useTaskRubrics';

export function buildRubricText(rubric: Rubric): string {
  const parts = [rubric.name, rubric.description].filter(Boolean);
  const criteriaLines = (rubric.criteria || [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((c) => `- ${c.name}: ${c.description}`.trim());
  return [...parts, ...criteriaLines].join('\n');
}
```

Se usa en dos sitios: `CreateWorkModal.tsx` (antes de crear el trabajo, cuando el
profesor ya ha elegido una rúbrica en el formulario) y `SaberTaggingPanel.tsx`
(sobre un trabajo ya existente).

### Nuevo componente compartido: `frontend/src/components/teacher/SaberTaggingPanel.tsx`

Extrae y reemplaza el bloque de etiquetado manual que hoy vive inline en
`WorkSaberDrawer.tsx` (`tagging`/`taggingLoading`/`taggingSaving`/`criteriaGroups`/
`selectedCriterionIds`/`openTagging`/`saveTagging`), añadiendo el asistente de IA.

**Props:**
```typescript
interface SaberTaggingPanelProps {
  workId: string;
  workSource: 'task' | 'activity';
  subjectAssignmentId: string;
  description?: string;
  valuationType: string;
  rubricId?: string | null;
  onSaved?: () => void;
}
```

**Comportamiento:**
- Al montarse: fetch en paralelo de `/criterion-assessment/applicable?subjectAssignmentId=`
  (pool de criterios aplicables) y `GET /tasks/:id` o `/activities/:id` (para
  precargar `selectedCriterionIds` desde `evaluationCriteria`) — misma lógica que
  `openTagging()` tenía hoy, pero corriendo siempre (no detrás de un botón "Etiquetar
  ahora"), ya que este panel YA es el punto de entrada explícito (se abre desde un
  botón "Saberes" en la fila, no está anidado dentro de otro contenido).
- Selector manual (`Select mode="multiple"`) — igual que hoy.
- Botón **"Sugerir con IA"**:
  - `setAiLoading(true)`
  - Si `valuationType === 'rubric' && rubricId`: `getRubric(rubricId)` (hook
    `useTaskRubrics`) → `buildRubricText(rubric)` → `rubricText`. Si `getRubric`
    devuelve `null` (fallo de red), se continúa sin `rubricText` (no bloquea la
    sugerencia, ver Manejo de errores).
  - `POST /criterion-knowledge/work-tagging/suggest` con
    `{ subjectAssignmentId, description, rubricText }` (`rubricText` omitido si no
    aplica).
  - La respuesta trae `{ suggestions: [{ basicKnowledgeId, code, name, criterionIds,
    confidence }] }` — cada sugerencia ya trae sus `criterionIds` LOMLOE asociados
    (mismo contrato que `CreateWorkModal.tsx` ya consume). Se listan como checkboxes
    (confidence ≥ 0.4 premarcados, igual que `CreateWorkModal`), y un botón
    "Confirmar y precargar criterios" añade sus `criterionIds` al `Select` ya
    existente (unión con la selección manual, sin pisarla) — mismo patrón que
    `applyAiTagging` en `CreateWorkModal.tsx`.
- Botón "Guardar criterios" → `PATCH /tasks/:id` o `/activities/:id` con
  `{criterionIds: selectedCriterionIds}` → `onSaved?.()`.

### `WorkSaberDrawer.tsx`

- Se elimina el bloque de etiquetado inline (`tagging`, `taggingLoading`,
  `taggingSaving`, `criteriaGroups`, `selectedCriterionIds`, `openTagging`,
  `saveTagging`, y el JSX correspondiente).
- `loadCell()` ya captura `subjectAssignmentId` desde `getCell()` — se mantiene.
- Se añade un fetch ligero (reemplaza lo que hacía `openTagging`) para obtener
  `description`, `valuationType`, `rubricId` del trabajo (`GET /tasks/:id` o
  `/activities/:id`), guardados en un nuevo estado `workMeta`.
- El botón "Editar criterios etiquetados"/"Etiquetar criterios ahora" pasa a abrir
  `<SaberTaggingPanel>` (montado condicionalmente, igual que antes se montaba el
  bloque inline) con los props derivados de `work`, `subjectAssignmentId` y
  `workMeta`.
- El comportamiento visible para el usuario es el mismo (mismo sitio, mismos
  botones), solo que ahora con opción de IA añadida.

### `TrabajosTab.tsx`

- Nueva acción de fila **"Saberes"** (icono `BulbOutlined` o similar), junto a
  Editar/Adjuntos/Rúbrica/Publicar/Cerrar/Eliminar.
- Abre un `Modal` (patrón igual al de "Adjuntos"/"Rúbrica" ya existentes en este
  fichero) con `<SaberTaggingPanel workId={r.id} workSource="task"
  subjectAssignmentId={subjectAssignmentId} description={r.description}
  valuationType={r.valuationType} rubricId={r.rubricId} onSaved={() => {
  message.success('Saberes actualizados'); }} />`. Todos los campos necesarios
  (`description`, `valuationType`, `rubricId`) ya están en la interfaz `TaskRow`
  existente — no hace falta ampliarla.

### `ActivitiesPage.tsx`

- Se añade `subjectAssignmentId: string` a la interfaz `Activity` (ya viene en la
  respuesta del backend, solo falta declararla en el tipo).
- Nueva acción de fila **"Saberes"** en la columna `actions` (~línea 713-750, junto
  a Ver valoraciones/Estadísticas/Editar/Duplicar/Eliminar).
- Abre un `Modal` con `<SaberTaggingPanel workId={record.id} workSource="activity"
  subjectAssignmentId={record.subjectAssignmentId} description={record.description}
  valuationType={record.valuationType} rubricId={record.rubricId}
  onSaved={fetchActivities /* o fetchSubjectActivities según viewMode */} />`.
- Disponible en ambas vistas (`list` y `subjects`), ya que ambas usan la misma
  `columns` definition.

### `CreateWorkModal.tsx`

- `runAiAnalyze` se extiende: si `form.getFieldValue('valuationType') === 'rubric'`
  y hay un `rubricId` seleccionado, se llama a `getRubric(rubricId)` (nuevo uso del
  hook `useTaskRubrics` en este componente) y se construye `rubricText` con
  `buildRubricText`. Se envía junto a `description` en el mismo `POST`. Si no hay
  rúbrica seleccionada (u otro `valuationType`), el comportamiento es exactamente
  el actual (solo `description`).
- La validación existente (`if (!description) { warning; return; }`) se relaja
  ligeramente: si hay `rubricText` disponible, ya no hace falta exigir
  `description` (una rúbrica ya describe de sobra qué se evalúa). Nueva condición:
  `if (!description && !rubricText) { warning('Escribe la descripción o
  selecciona una rúbrica'); return; }`.

## Manejo de errores

- Si `getRubric(rubricId)` falla (network/404): se continúa la sugerencia de IA
  solo con `description` (si existe) en vez de bloquear todo el flujo; si tampoco
  hay `description`, se muestra el mismo aviso que hoy ("Escribe la descripción o
  selecciona una rúbrica un poco más completa").
- Si `POST /criterion-knowledge/work-tagging/suggest` falla: mismo comportamiento
  que ya existe en `CreateWorkModal` (`message.error('No se pudo analizar con
  IA')`), reutilizado tal cual en `SaberTaggingPanel`.
- Si el endpoint devuelve `suggestions: []` (sin API key configurada y sin match
  léxico, o sencillamente nada relevante): se muestra un `Empty`/mensaje
  informativo ("La IA no encontró saberes relacionados; puedes etiquetar
  manualmente") en vez de una lista vacía silenciosa.

## Testing

- `rubricText.test.ts`: casos con/sin `description` de rúbrica, orden de
  criterios por `order`, rúbrica sin criterios.
- `SaberTaggingPanel.test.tsx`: carga inicial (criterios aplicables + selección
  precargada), guardado manual, sugerencia de IA (rúbrica → incluye `rubricText`
  en el POST; no-rúbrica → no lo incluye), fusión de sugerencias con selección
  manual existente, error de red en `getRubric` no bloquea el flujo.
- `WorkSaberDrawer.test.tsx`: actualizar para reflejar que ahora monta
  `SaberTaggingPanel` en vez del bloque inline (mock del componente o verificación
  de que recibe las props correctas).
- `TrabajosTab.test.tsx`: nuevo test para el botón "Saberes" abriendo el modal con
  los props correctos.
- `ActivitiesPage.tsx` no tiene ningún fichero de test hoy (confirmado, no existe
  `__tests__/ActivitiesPage*`). Se crea `ActivitiesPage.test.tsx` nuevo, con un
  test mínimo y acotado: dado un listado con una actividad, el botón "Saberes"
  de su fila abre el modal con `<SaberTaggingPanel>` recibiendo
  `workSource="activity"` y el `subjectAssignmentId` correcto — no se amplía a
  cubrir el resto de la página (2246 líneas, fuera de alcance de este cambio).
- `CreateWorkModal.test.tsx`: nuevo test verificando que al haber `valuationType:
  'rubric'` + `rubricId` seleccionado, el POST incluye `rubricText` derivado de la
  rúbrica mockeada.

## Fuera de alcance

- No se toca `TasksPage.tsx` ni `TaskAttachmentsPage.tsx` (retirada completa
  sigue diferida, según roadmap).
- No se añade ningún campo nuevo de "descripción para IA" — se reutiliza el
  existente, según decisión del usuario.
- No se cambia el algoritmo de sugerencia del backend (`ai-suggestion.service.ts`)
  — ya soporta lo necesario.
- No se persiste ningún resultado de IA automáticamente — sigue siendo
  sugerencia + confirmación manual del profesor, igual que hoy en
  `CreateWorkModal`.
