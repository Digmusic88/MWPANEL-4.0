# Catálogo de saberes filtrado por curso (arregla ESO) — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Que el catálogo de saberes y la sugerencia IA del etiquetado de rúbricas devuelvan solo los saberes del curso del grupo del rubric (arregla ESO sin migrar datos).

**Architecture:** `RubricCriterionKnowledgeService` resuelve el contexto de curso/ciclo del rubric (vía su subjectAssignment → classGroups.courses, igual que `ApplicableCriteriaService`) y filtra el catálogo/sugerencia agregando por nombre de asignatura. Fallback sin filtro cuando no hay contexto (retrocompatible). Frontend pasa `rubricId` a la llamada del catálogo.

**Tech Stack:** NestJS, TypeORM, PostgreSQL, React, Jest, Vitest.

## Global Constraints

- Patrón a replicar EXACTO: `ApplicableCriteriaService.getForAssignment` — resuelve `courseIds`/`cycleIds` de `assignment.classGroups[].courses[]` (`course.id` y `course.cycle.id`), agrega subjects por `name`, y filtra por `(courseId ∈ courseIds) OR (cycleId ∈ cycleIds)`.
- `resolveCourseContext` es FAIL-SOFT: cualquier fallo → `{ courseIds: [], cycleIds: [] }` → fallback sin filtro. Nunca lanza.
- Retrocompatibilidad TOTAL: sin `rubricId` o sin contexto de curso, `listBasicKnowledgeForSubject` devuelve EXACTAMENTE lo de hoy (solo los saberes del `subjectId` recibido). Las rúbricas plantilla (sin assignment) siguen igual.
- NO migrar datos ESO, NO tocar `ApplicableCriteriaService`, NO re-asignar grupos.
- Deploy backend: `ultra-fast-rebuild.sh` + verificar no-stale. Frontend: `npm run build` + `sudo cp -r dist/* frontend-dist/`.
- PRODUCCIÓN: nunca `git add -A`/`.` ni `git stash` — rutas exactas.

---

### Task 1: Backend — catálogo + sugerencia filtrados por curso + tests

**Files:**
- Modify: `backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts`
- Modify: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts`
- Modify: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module.ts`
- Test: `backend/src/modules/rubric-criterion-knowledge/services/__tests__/saber-catalog-by-course.spec.ts`

**Interfaces:**
- Consumes: entidades `Rubric` (`../activities/entities/rubric.entity`), `SubjectAssignment` (`../students/entities/subject-assignment.entity`), `Subject` (`../students/entities/subject.entity`); `BasicKnowledge` (ya inyectado como `bkRepo`).
- Produces: `resolveCourseContext(rubricId?): Promise<{courseIds: string[]; cycleIds: string[]}>`; `listBasicKnowledgeForSubject(subjectId, rubricId?)` course-aware; `suggestForCriterion`/`suggestForRubric` con pool filtrado; endpoint `GET subjects/:subjectId/basic-knowledge` acepta `?rubricId=`.

- [ ] **Step 1: Confirmar rutas/relaciones reales**

```bash
cd backend
grep -n "subjectAssignmentId\|class Rubric" src/modules/activities/entities/rubric.entity.ts
grep -n "classGroups\|class SubjectAssignment\|subject\b" src/modules/students/entities/subject-assignment.entity.ts | head
grep -n "class Subject\b\|name" src/modules/students/entities/subject.entity.ts | head
```

Confirma: `Rubric.subjectAssignmentId`; `SubjectAssignment` tiene relación `classGroups` (o `classGroup`) y `subject`; `ClassGroup` tiene `courses` con `cycle`. Ajusta las relaciones del `findOne` a los nombres reales (mira cómo las nombra `ApplicableCriteriaService.getForAssignment` en `criterion-assessment/services/applicable-criteria.service.ts` — replica esos nombres de relación exactos).

- [ ] **Step 2: Escribir los tests que fallan primero**

Crear `backend/src/modules/rubric-criterion-knowledge/services/__tests__/saber-catalog-by-course.spec.ts`:

```typescript
import { RubricCriterionKnowledgeService } from '../rubric-criterion-knowledge.service';

function bkRow(id: string, subjectId: string, courseId: string | null, cycleId: string | null, code = id) {
  return { id, subjectId, courseId, cycleId, code, title: `T-${id}`, order: 0 };
}

describe('listBasicKnowledgeForSubject — filtrado por curso', () => {
  function build(opts: { pickedSubjectName: string; sameNameSubjectIds: string[]; allSaberes: any[]; context: { courseIds: string[]; cycleIds: string[] } }) {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.subjectRepo = {
      findOne: jest.fn(async (q: any) => ({ id: q.where.id, name: opts.pickedSubjectName })),
      find: jest.fn(async () => opts.sameNameSubjectIds.map((id) => ({ id, name: opts.pickedSubjectName }))),
    };
    svc.bkRepo = { find: jest.fn(async (q: any) => {
      // emula where: { subjectId In(...) } sin filtro de curso; el servicio filtra en memoria O en query.
      return opts.allSaberes.filter((s) => opts.sameNameSubjectIds.includes(s.subjectId));
    }) };
    svc.resolveCourseContext = jest.fn(async () => opts.context);
    return svc as RubricCriterionKnowledgeService;
  }

  it('CON contexto de curso: agrega por nombre y filtra por courseId/cycleId', async () => {
    // Canónica MAT-1ESO con saberes de 3 cursos; contexto = curso C3.
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-1ESO'],
      allSaberes: [
        bkRow('K1', 'MAT-1ESO', 'C1', null),
        bkRow('K2', 'MAT-1ESO', 'C3', null),
        bkRow('K3', 'MAT-1ESO', 'C3', null),
      ],
      context: { courseIds: ['C3'], cycleIds: [] },
    });
    const res = await svc.listBasicKnowledgeForSubject('MAT-1ESO', 'RUB1');
    expect(res.map((r) => r.id).sort()).toEqual(['K2', 'K3']);
  });

  it('SIN contexto (rubric sin curso): devuelve solo los saberes del subject pedido (fallback)', async () => {
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-1ESO', 'MAT-2ESO'],
      allSaberes: [bkRow('K1', 'MAT-1ESO', 'C1', null), bkRow('K9', 'MAT-2ESO', 'C2', null)],
      context: { courseIds: [], cycleIds: [] },
    });
    // Fallback: sólo subjectId pedido → K1 (de MAT-1ESO), no K9.
    (svc as any).bkRepo.find = jest.fn(async (q: any) => [bkRow('K1', 'MAT-1ESO', 'C1', null)]);
    const res = await svc.listBasicKnowledgeForSubject('MAT-1ESO');
    expect(res.map((r) => r.id)).toEqual(['K1']);
  });

  it('filtra también por cycleId (Primaria): un saber de otro ciclo se excluye', async () => {
    const svc = build({
      pickedSubjectName: 'Matemáticas',
      sameNameSubjectIds: ['MAT-6P'],
      allSaberes: [bkRow('KA', 'MAT-6P', null, 'CIC3'), bkRow('KB', 'MAT-6P', null, 'CIC1')],
      context: { courseIds: [], cycleIds: ['CIC3'] },
    });
    const res = await svc.listBasicKnowledgeForSubject('MAT-6P', 'RUB1');
    expect(res.map((r) => r.id)).toEqual(['KA']);
  });
});

describe('resolveCourseContext', () => {
  it('junta courseIds y cycleIds de classGroups.courses del assignment del rubric', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.rubricRepo = { findOne: jest.fn(async () => ({ id: 'RUB1', subjectAssignmentId: 'SA1' })) };
    svc.assignmentRepo = { findOne: jest.fn(async () => ({
      id: 'SA1',
      classGroups: [{ courses: [{ id: 'C3', cycle: { id: 'CIC2' } }] }],
    })) };
    const ctx = await svc.resolveCourseContext('RUB1');
    expect(ctx.courseIds).toEqual(['C3']);
    expect(ctx.cycleIds).toEqual(['CIC2']);
  });

  it('fail-soft: sin rubricId devuelve contexto vacío sin lanzar', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    const ctx = await svc.resolveCourseContext(undefined);
    expect(ctx).toEqual({ courseIds: [], cycleIds: [] });
  });
});
```

Nota: los nombres de repos internos (`subjectRepo`, `rubricRepo`, `assignmentRepo`) son el contrato que el Step 3 debe inyectar con esos mismos nombres.

- [ ] **Step 3: Implementar en el servicio**

En `rubric-criterion-knowledge.service.ts`:
- Añadir imports de `Rubric`, `SubjectAssignment`, `Subject` y sus `@InjectRepository` al constructor: `rubricRepo`, `assignmentRepo`, `subjectRepo` (`bkRepo` ya existe).
- `resolveCourseContext(rubricId?)`:

```typescript
async resolveCourseContext(rubricId?: string): Promise<{ courseIds: string[]; cycleIds: string[] }> {
  const empty = { courseIds: [], cycleIds: [] };
  try {
    if (!rubricId) return empty;
    const rubric = await this.rubricRepo.findOne({ where: { id: rubricId } });
    const saId = (rubric as any)?.subjectAssignmentId;
    if (!saId) return empty;
    const assignment = await this.assignmentRepo.findOne({
      where: { id: saId },
      relations: ['classGroups', 'classGroups.courses', 'classGroups.courses.cycle'],
    });
    const courseIds = new Set<string>();
    const cycleIds = new Set<string>();
    for (const g of ((assignment as any)?.classGroups || [])) {
      for (const c of (g.courses || [])) {
        if (c.id) courseIds.add(c.id);
        if (c.cycle?.id) cycleIds.add(c.cycle.id);
      }
    }
    return { courseIds: [...courseIds], cycleIds: [...cycleIds] };
  } catch { return empty; }
}
```

(Confirma en el Step 1 el nombre real de la relación — `classGroups` vs `classGroup` — y ajústalo, mirando `ApplicableCriteriaService`.)

- `listBasicKnowledgeForSubject(subjectId, rubricId?)`:

```typescript
async listBasicKnowledgeForSubject(subjectId: string, rubricId?: string): Promise<{ id: string; code: string; title: string }[]> {
  const ctx = await this.resolveCourseContext(rubricId);
  const hasContext = ctx.courseIds.length > 0 || ctx.cycleIds.length > 0;
  if (!hasContext) {
    const own = await this.bkRepo.find({ where: { subjectId }, order: { order: 'ASC' } });
    return own.map((s) => ({ id: s.id, code: s.code, title: s.title }));
  }
  const picked = await this.subjectRepo.findOne({ where: { id: subjectId } });
  const name = (picked as any)?.name;
  if (!name) return [];
  const sameName = await this.subjectRepo.find({ where: { name } });
  const subjectIds = sameName.map((s) => s.id);
  const rows = await this.bkRepo.find({ where: { subjectId: In(subjectIds) }, order: { order: 'ASC' } });
  const filtered = rows.filter((r: any) =>
    (r.courseId && ctx.courseIds.includes(r.courseId)) ||
    (r.cycleId && ctx.cycleIds.includes(r.cycleId)),
  );
  const seen = new Set<string>();
  const out: { id: string; code: string; title: string }[] = [];
  for (const r of filtered) { if (!seen.has(r.id)) { seen.add(r.id); out.push({ id: r.id, code: r.code, title: r.title }); } }
  return out;
}
```

(Importar `In` de `typeorm` si no está.)

- `suggestForCriterion(subjectId, description, rubricId?)`: cambiar el pool de candidatos para reutilizar el catálogo filtrado. En vez de `bkRepo.find({ where: { subjectId } })`, resolver los IDs vía `listBasicKnowledgeForSubject(subjectId, rubricId)` y cargar esos `BasicKnowledge` completos (o replicar el filtro). Mantener el resto igual. Añadir `rubricId?` como 3er parámetro opcional (retrocompatible).
- `suggestForRubric(rubricId, subjectId)`: ya tiene `rubricId`; pasar ese `rubricId` a `suggestForCriterion(subjectId, criterion.description||name, rubricId)` para cada criterio.

- [ ] **Step 4: Controller — aceptar `?rubricId=` en el catálogo**

En `rubric-criterion-knowledge.controller.ts`, la ruta `@Get('subjects/:subjectId/basic-knowledge')` pasa a leer `@Query('rubricId') rubricId?: string` y llamar `listBasicKnowledgeForSubject(subjectId, rubricId)`. Añadir `Query` al import de `@nestjs/common` si falta.

- [ ] **Step 5: Módulo — registrar entidades**

En `rubric-criterion-knowledge.module.ts`, añadir `Rubric`, `SubjectAssignment`, `Subject` al `TypeOrmModule.forFeature([...])` (solo entidades, sin cambios de providers). Importarlas de sus rutas reales.

- [ ] **Step 6: Tests + compilar**

```bash
cd backend && npx jest src/modules/rubric-criterion-knowledge/services/__tests__/saber-catalog-by-course.spec.ts && npx jest src/modules/rubric-criterion-knowledge && npx tsc --noEmit
```

Expected: nuevos tests verdes; los tests bulk existentes (`rubric-bulk-suggest.spec.ts`) siguen verdes; tsc limpio.

- [ ] **Step 7: Commit**

```bash
git add backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module.ts backend/src/modules/rubric-criterion-knowledge/services/__tests__/saber-catalog-by-course.spec.ts
git commit -m "feat(saberes): catálogo y sugerencia de saberes filtrados por curso del rubric (arregla ESO)"
```

---

### Task 2: Frontend (pasar rubricId al catálogo) + deploy + E2E

**Files:**
- Modify: `frontend/src/components/rubrics/RubricBulkSaberSuggestModal.tsx`
- Modify: `frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx`

- [ ] **Step 1: Pasar `rubricId` en la llamada del catálogo del modal bulk**

En `RubricBulkSaberSuggestModal.tsx`, la llamada `apiClient.get('/rubric-criterion-knowledge/subjects/${subjectId}/basic-knowledge')` pasa a `.../basic-knowledge?rubricId=${rubricId}` (el componente ya tiene `rubricId` en props). Sin más cambios (suggest-all ya lleva rubricId).

- [ ] **Step 2: Igual en el panel por-criterio**

En `RubricCriterionSaberTaggingPanel.tsx`, la llamada análoga al catálogo pasa `?rubricId=` si el componente tiene un rubricId disponible (deriva del `rubricCriterionId`/props; si no lo tiene a mano, déjalo sin el query — el backend hace fallback sin filtro, retrocompatible). No inventar una fuente de rubricId nueva; usar la que ya exista en el componente o dejarlo.

- [ ] **Step 3: Typecheck + build + deploy**

```bash
cd frontend && npx tsc --noEmit 2>&1 | grep -iE "RubricBulkSaberSuggestModal|RubricCriterionSaberTaggingPanel" || echo "sin errores en estos ficheros"
# backend ya desplegado en Task 1? No: desplegar backend también aquí si Task 1 no se desplegó.
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
docker inspect mw-panel-backend-prod --format 'RestartCount={{.RestartCount}}'
cd frontend && npm run build && sudo cp -r dist/* /opt/mw-panel/frontend-dist/
```

Expected: tsc sin errores en los ficheros tocados; backend RestartCount=0; build OK.

- [ ] **Step 4: Commit frontend**

```bash
git add frontend/src/components/rubrics/RubricBulkSaberSuggestModal.tsx frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx
git commit -m "feat(saberes): el catálogo del etiquetado de rúbricas pasa rubricId para filtrar por curso"
```

- [ ] **Step 5: Verificación E2E en producción**

```bash
# Rúbrica de un grupo real de 3º ESO Matemáticas (Grupo 5/6, asignados a MAT-3ESO).
# Resolver un rubricId de un subjectAssignment de esos grupos, y su subject canónico con saberes.
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT r.id AS rubric_id, r.\"subjectAssignmentId\", cg.name AS grupo
FROM rubrics r JOIN subject_assignments sa ON sa.id=r.\"subjectAssignmentId\"
JOIN subjects s ON s.id=sa.\"subjectId\"
LEFT JOIN class_groups cg ON cg.id=sa.\"classGroupId\"
WHERE s.name='Matemáticas' AND s.code LIKE '%ESO%' LIMIT 3;"
# Con un rubricId de ESO y el subjectId canónico MAT-1ESO, comparar catálogo CON y SIN rubricId:
# (firmar JWT teacher del dueño; ver patrón en la sesión). Esperado: CON rubricId → solo los saberes
# del curso del grupo (p.ej. ~60 de 3º ESO); SIN rubricId → los 175 del canónico (comportamiento viejo).
```

Verificación esperada: con `?rubricId=<eso>` el catálogo devuelve MENOS saberes (solo el curso del grupo) que sin él; en un rubric de Primaria el catálogo no cambia respecto a hoy (no-regresión). Si no hay rúbricas ESO reales todavía, verificar la lógica con el endpoint directamente sobre el subject canónico + un rubricId de un assignment ESO cualquiera.

- [ ] **Step 6: Actualizar memoria**

Actualizar `project_saberes_auto_evaluacion_futuro.md`: hueco de ESO CERRADO por filtrado en lectura (no migración); el catálogo/sugerencia de saberes ahora se filtra por el curso del grupo del rubric.
