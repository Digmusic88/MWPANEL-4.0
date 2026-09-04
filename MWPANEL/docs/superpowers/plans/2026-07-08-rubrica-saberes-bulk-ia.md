# Etiquetado ágil de saberes por sección de rúbrica (bulk + IA) — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un botón a nivel de rúbrica que sugiere con IA los saberes de TODAS sus secciones a la vez y los confirma en una sola vista, para poblar ágilmente los enlaces saber↔criterio-de-rúbrica.

**Architecture:** Amplía el módulo `rubric-criterion-knowledge` (Sub-proyecto 1) con 2 endpoints bulk que orquestan los métodos por-criterio ya existentes. Frontend: un botón en `RubricEditor.tsx` abre un modal nuevo de revisión de todas las secciones. Reutiliza el motor de auto-evaluación y el backfill (ya desplegados) sin tocarlos.

**Tech Stack:** NestJS, TypeORM, PostgreSQL, React + Ant Design, Jest, Vitest.

## Global Constraints

- NO se reconstruye nada de Sub-proyecto 1: `suggestForCriterion`, `replaceLinks`, `getConfirmedForCriterion`, el catálogo de saberes por asignatura, `AiSuggestionService` y el panel por-criterio se REUTILIZAN tal cual.
- La sugerencia bulk corre las N llamadas IA en **paralelo** (`Promise.all`): cada llamada IA tarda hasta ~20s y nginx corta a 60s; secuencial con 5 criterios daría 504. Fail-soft por criterio: un criterio cuya IA falla vuelve con `suggestions: []`, sin abortar el resto.
- La IA solo SUGIERE; nada se guarda hasta que el profesor pulsa "Guardar todo". El re-backfill es un botón EXPLÍCITO tras guardar (no automático), reutilizando `POST /work-basic-knowledge-assessment/backfill` (ya existe, `@Roles ADMIN`).
- El selector de asignatura arriba SOLO lista asignaturas que TIENEN saberes (catálogo no vacío) — hay ~21 filas duplicadas de cada asignatura (mismo nombre, distinto id) y muchas están vacías; listar todas confunde y elegir una vacía da 0 sugerencias. Por defecto se elige la asignatura con MÁS saberes de la lista (o el `defaultSubjectId` si viene y está en la lista con saberes). Editable.
- Endpoints nuevos `@Roles(TEACHER, ADMIN)`. Rutas `rubrics/:rubricId/...` declaradas ANTES de las rutas `:criterionId` del controller (defensa de orden).
- Deploy backend: `/opt/mw-panel/ultra-fast-rebuild.sh` + verificar no-stale (ficheros dist + rutas `Mapped` + RestartCount=0). Deploy frontend: `npm run build` + `sudo cp -r dist/* /opt/mw-panel/frontend-dist/`.
- PRODUCCIÓN: nunca `git add -A`/`.` ni `git stash` — rutas exactas.

---

### Task 1: Backend — endpoints bulk `suggest-all` y `replace-all` + tests

**Files:**
- Modify: `backend/src/modules/rubric-criterion-knowledge/dto/rubric-criterion-knowledge.dto.ts`
- Modify: `backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts`
- Modify: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts`
- Test: `backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-bulk-suggest.spec.ts`

**Interfaces:**
- Consumes: métodos ya existentes del mismo servicio `suggestForCriterion(subjectId, description)`, `getConfirmedForCriterion(rubricCriterionId)`, `replaceLinks(rubricCriterionId, basicKnowledgeIds, userId)`; entidad `RubricCriterion` (ya en el `forFeature` del módulo).
- Produces: `RubricCriterionKnowledgeService.suggestForRubric(rubricId, subjectId): Promise<{ criteria: { rubricCriterionId, name, alreadyLinked, suggestions }[] }>`, `replaceLinksForRubric(rubricId, links, userId): Promise<{ saved: number }>`; rutas `POST rubrics/:rubricId/suggest-all` y `PUT rubrics/:rubricId`.

- [ ] **Step 1: Añadir los DTOs**

En `dto/rubric-criterion-knowledge.dto.ts`, añadir al final:

```typescript
export class SuggestRubricDto {
  @IsString()
  subjectId: string;
}

export class RubricLinkEntryDto {
  @IsString()
  rubricCriterionId: string;

  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  basicKnowledgeIds: string[];
}

export class ReplaceRubricLinksDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RubricLinkEntryDto)
  links: RubricLinkEntryDto[];
}
```

Añadir a los imports de arriba del fichero lo que falte: `ValidateNested` de `class-validator` y `Type` de `class-transformer`.

- [ ] **Step 2: Escribir los tests que fallan primero**

Crear `backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-bulk-suggest.spec.ts`:

```typescript
import { RubricCriterionKnowledgeService } from '../rubric-criterion-knowledge.service';

describe('RubricCriterionKnowledgeService.suggestForRubric', () => {
  function build(opts: {
    criteria: any[];
    suggestImpl?: (subjectId: string, description?: string) => Promise<any>;
    confirmedImpl?: (id: string) => Promise<any>;
  }) {
    const criteriaRepo = { find: jest.fn(async () => opts.criteria) } as any;
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.criteriaRepo = criteriaRepo;
    svc.suggestForCriterion = jest.fn(opts.suggestImpl ?? (async () => ({ suggestions: [{ basicKnowledgeId: 'K1', name: 'Saber 1', confidence: 0.9 }] })));
    svc.getConfirmedForCriterion = jest.fn(opts.confirmedImpl ?? (async () => []));
    return svc as RubricCriterionKnowledgeService;
  }

  it('agrega sugerencias + alreadyLinked de todos los criterios de la rúbrica', async () => {
    const svc = build({
      criteria: [
        { id: 'RC1', name: 'Ortografía', description: 'Acentuación' },
        { id: 'RC2', name: 'Gramática', description: 'Sintagma nominal' },
      ],
      confirmedImpl: async (id) => (id === 'RC1' ? [{ id: 'KX', code: 'D.1', title: 'Ya enlazado' }] : []),
    });
    const res = await svc.suggestForRubric('RUB1', 'SUBJ1');
    expect(res.criteria).toHaveLength(2);
    const rc1 = res.criteria.find((c) => c.rubricCriterionId === 'RC1')!;
    expect(rc1.name).toBe('Ortografía');
    expect(rc1.alreadyLinked).toEqual([{ id: 'KX', code: 'D.1', title: 'Ya enlazado' }]);
    expect(rc1.suggestions[0].basicKnowledgeId).toBe('K1');
  });

  it('fail-soft por criterio: si la IA lanza para uno, ese vuelve con suggestions vacías y NO aborta el resto', async () => {
    const svc = build({
      criteria: [
        { id: 'RC1', name: 'Ortografía', description: 'Acentuación' },
        { id: 'RC2', name: 'Gramática', description: 'Sintagma' },
      ],
      suggestImpl: async (_s, description) => {
        if (description === 'Acentuación') throw new Error('IA timeout');
        return { suggestions: [{ basicKnowledgeId: 'K2', name: 'Saber 2', confidence: 0.8 }] };
      },
    });
    const res = await svc.suggestForRubric('RUB1', 'SUBJ1');
    const rc1 = res.criteria.find((c) => c.rubricCriterionId === 'RC1')!;
    const rc2 = res.criteria.find((c) => c.rubricCriterionId === 'RC2')!;
    expect(rc1.suggestions).toEqual([]);
    expect(rc2.suggestions[0].basicKnowledgeId).toBe('K2');
  });

  it('pasa description||name como texto a suggestForCriterion', async () => {
    const svc = build({ criteria: [{ id: 'RC1', name: 'Ortografía', description: '' }] });
    await svc.suggestForRubric('RUB1', 'SUBJ1');
    expect((svc as any).suggestForCriterion).toHaveBeenCalledWith('SUBJ1', 'Ortografía');
  });
});

describe('RubricCriterionKnowledgeService.replaceLinksForRubric', () => {
  it('llama a replaceLinks una vez por entrada y cuenta saved', async () => {
    const svc: any = Object.create(RubricCriterionKnowledgeService.prototype);
    svc.replaceLinks = jest.fn(async () => {});
    const res = await svc.replaceLinksForRubric('RUB1', [
      { rubricCriterionId: 'RC1', basicKnowledgeIds: ['K1', 'K2'] },
      { rubricCriterionId: 'RC2', basicKnowledgeIds: [] },
    ], 'USER1');
    expect(svc.replaceLinks).toHaveBeenCalledTimes(2);
    expect(svc.replaceLinks).toHaveBeenCalledWith('RC1', ['K1', 'K2'], 'USER1');
    expect(res.saved).toBe(2);
  });
});
```

- [ ] **Step 3: Ejecutar los tests (deben fallar: métodos no existen)**

```bash
cd backend && npx jest src/modules/rubric-criterion-knowledge/services/__tests__/rubric-bulk-suggest.spec.ts
```

Expected: FAIL ("suggestForRubric is not a function").

- [ ] **Step 4: Inyectar el repo de RubricCriterion y añadir los 2 métodos**

En `services/rubric-criterion-knowledge.service.ts`:
- Añadir el import `import { RubricCriterion } from '../../activities/entities/rubric-criterion.entity';` (si no está ya).
- Añadir al constructor el parámetro `@InjectRepository(RubricCriterion) private readonly criteriaRepo: Repository<RubricCriterion>,` (la entidad ya está en el `forFeature` del módulo).
- Añadir los métodos:

```typescript
  async suggestForRubric(
    rubricId: string, subjectId: string,
  ): Promise<{ criteria: { rubricCriterionId: string; name: string; alreadyLinked: { id: string; code: string; title: string }[]; suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] }[] }> {
    const criteria = await this.criteriaRepo.find({ where: { rubricId } });
    const results = await Promise.all(criteria.map(async (c) => {
      const alreadyLinked = await this.getConfirmedForCriterion(c.id).catch(() => []);
      let suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] = [];
      try {
        const r = await this.suggestForCriterion(subjectId, c.description || c.name);
        suggestions = r.suggestions;
      } catch {
        suggestions = [];
      }
      return { rubricCriterionId: c.id, name: c.name, alreadyLinked, suggestions };
    }));
    return { criteria: results };
  }

  async replaceLinksForRubric(
    rubricId: string,
    links: { rubricCriterionId: string; basicKnowledgeIds: string[] }[],
    userId: string,
  ): Promise<{ saved: number }> {
    let saved = 0;
    for (const l of links) {
      await this.replaceLinks(l.rubricCriterionId, l.basicKnowledgeIds, userId);
      saved++;
    }
    return { saved };
  }
```

Nota: `getConfirmedForCriterion` recibe un `.catch(() => [])` para que un fallo puntual de lectura de un criterio tampoco tumbe la vista completa (mismo espíritu fail-soft que las sugerencias).

- [ ] **Step 5: Ejecutar los tests (deben pasar)**

```bash
cd backend && npx jest src/modules/rubric-criterion-knowledge/services/__tests__/rubric-bulk-suggest.spec.ts && npx tsc --noEmit
```

Expected: 4/4 en verde; tsc limpio.

- [ ] **Step 6: Añadir las 2 rutas al controller**

En `rubric-criterion-knowledge.controller.ts`, añadir el import de los DTOs nuevos (`SuggestRubricDto`, `ReplaceRubricLinksDto`) y, ANTES de la ruta `@Get(':criterionId')` (para que el prefijo literal `rubrics` no se capture como un `:criterionId`), añadir:

```typescript
  @Post('rubrics/:rubricId/suggest-all')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  suggestAll(@Param('rubricId') rubricId: string, @Body() dto: SuggestRubricDto) {
    return this.service.suggestForRubric(rubricId, dto.subjectId);
  }

  @Put('rubrics/:rubricId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  replaceAll(@Param('rubricId') rubricId: string, @Body() dto: ReplaceRubricLinksDto, @Request() req: any) {
    return this.service.replaceLinksForRubric(rubricId, dto.links, req.user.id);
  }
```

(usa los mismos decoradores/imports que las rutas existentes: `@Post`, `@Put`, `@Param`, `@Body`, `@Request`, `UserRole` ya están importados).

- [ ] **Step 7: Compilar**

```bash
cd backend && npx tsc --noEmit
```

Expected: sin errores.

- [ ] **Step 8: Commit**

```bash
git add backend/src/modules/rubric-criterion-knowledge/dto/rubric-criterion-knowledge.dto.ts backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-bulk-suggest.spec.ts
git commit -m "feat(saberes): endpoints bulk suggest-all/replace-all de saberes por rúbrica"
```

---

### Task 2: Deploy backend + verificación (GATE)

**Files:** Ninguno (deploy + verificación).

- [ ] **Step 1: Deploy**

```bash
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
```

- [ ] **Step 2: Verificar no-stale + rutas mapeadas + arranque limpio**

```bash
docker logs mw-panel-backend-prod 2>&1 | grep -iE "Mapped.*rubrics/.*suggest-all|Mapped.*rubric-criterion-knowledge/rubrics|Nest application successfully started|Cannot resolve|circular"
docker inspect mw-panel-backend-prod --format 'RestartCount={{.RestartCount}}'
curl -s https://plataforma.mundoworld.school/api/health/status
```

Expected: ambas rutas `POST .../rubrics/:rubricId/suggest-all` y `PUT .../rubrics/:rubricId` mapeadas; "Nest application successfully started"; RestartCount=0; health OK.

- [ ] **Step 3: Smoke test de suggest-all sobre una rúbrica real (JWT profesor firmado en el contenedor)**

```bash
# Rúbrica real "Lengua tema 1": f4af3f29-a6f3-4679-a8f6-ea1e3ddce722. subjectId de Lengua: resolver.
SUBJ=$(docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -t -c "SELECT s.id FROM subjects s JOIN subject_assignments sa ON sa.\"subjectId\"=s.id WHERE sa.id='0b043991-a16e-4826-97c1-0ce3b08fab5c';" | tr -d ' ')
TOKEN=$(docker exec mw-panel-backend-prod node -e "const jwt=require('jsonwebtoken');require('dotenv').config();console.log(jwt.sign({sub:'59eb6f39-e1ec-435a-aec5-d640c28ff3f8',role:'teacher'},process.env.JWT_SECRET,{expiresIn:'10m'}));" 2>&1 | tail -1)
curl -s -X POST "http://localhost:3000/api/rubric-criterion-knowledge/rubrics/f4af3f29-a6f3-4679-a8f6-ea1e3ddce722/suggest-all" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "{\"subjectId\":\"$SUBJ\"}" | head -c 800
```

Expected: JSON `{ criteria: [ { rubricCriterionId, name, alreadyLinked, suggestions } x5 ] }` — 5 secciones, cada una con sugerencias de IA (o `[]` si la IA no acertó, pero sin error 500). NO escribe nada (solo sugiere).

---

### Task 3: Frontend — modal bulk + botón en RubricEditor + endpoint subjects-with-knowledge + tests

**Files:**
- Modify: `backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts`
- Modify: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts`
- Create: `frontend/src/components/rubrics/RubricBulkSaberSuggestModal.tsx`
- Modify: `frontend/src/components/rubrics/RubricEditor.tsx`
- Test: `frontend/src/components/rubrics/__tests__/RubricBulkSaberSuggestModal.test.tsx`

**Interfaces:**
- Consumes: `POST /rubric-criterion-knowledge/rubrics/:rubricId/suggest-all`, `PUT /rubric-criterion-knowledge/rubrics/:rubricId`, `GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge`, `POST /work-basic-knowledge-assessment/backfill` (Task 1 + ya existentes).
- Produces: `GET /rubric-criterion-knowledge/subjects-with-knowledge` → `{ id, name, count }[]` (solo asignaturas con count>0, orden count desc).

- [ ] **Step 0 (backend): endpoint `subjects-with-knowledge`**

En `services/rubric-criterion-knowledge.service.ts` añadir:

```typescript
  async listSubjectsWithKnowledge(): Promise<{ id: string; name: string; count: number }[]> {
    const rows = await this.bkRepo
      .createQueryBuilder('bk')
      .innerJoin('bk.subject', 's')
      .select('s.id', 'id')
      .addSelect('s.name', 'name')
      .addSelect('COUNT(bk.id)', 'count')
      .groupBy('s.id')
      .addGroupBy('s.name')
      .orderBy('COUNT(bk.id)', 'DESC')
      .getRawMany();
    return rows.map((r) => ({ id: r.id, name: r.name, count: Number(r.count) }));
  }
```

Nota: verifica la relación real `BasicKnowledge.subject` (o el nombre de la FK `subjectId`) antes de dar por buena la `innerJoin('bk.subject', 's')` — si `BasicKnowledge` no tiene la relación mapeada, usa un join por `subjectId` a la tabla `subjects` con `.innerJoin('subjects', 's', 's.id = bk.subjectId')` y `s.name`. Corre `tsc --noEmit` para confirmarlo.

En `rubric-criterion-knowledge.controller.ts`, ANTES de la ruta `@Get(':criterionId')` (para que `subjects-with-knowledge` no se capture como `:criterionId`), añadir:

```typescript
  @Get('subjects-with-knowledge')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  subjectsWithKnowledge() {
    return this.service.listSubjectsWithKnowledge();
  }
```

(la ruta ya existente `GET subjects/:subjectId/basic-knowledge` también empieza por `subjects` pero tiene distinto nº de segmentos, no colisiona; declárala igualmente antes de `:criterionId`.)

Añadir un test corto en `services/__tests__/rubric-bulk-suggest.spec.ts` (o un fichero nuevo) que verifique que `listSubjectsWithKnowledge` mapea `count` a número y respeta el orden desc (mockeando el query builder que devuelve `getRawMany`).

- [ ] **Step 1: Crear el modal**

Crear `frontend/src/components/rubrics/RubricBulkSaberSuggestModal.tsx`:

```typescript
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Select, Button, Spin, message, Typography, Space, Alert, Divider } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';

interface SubjectLite { id: string; name: string; code: string; }
interface SaberLite { id: string; code: string; title: string; }

export interface RubricBulkSaberSuggestModalProps {
  open: boolean;
  onClose: () => void;
  rubricId: string;
  defaultSubjectId?: string;
  isAdmin?: boolean;
  onSaved?: () => void;
}

interface SectionState {
  rubricCriterionId: string;
  name: string;
  selectedIds: string[]; // saberes elegidos para guardar
}

const RubricBulkSaberSuggestModal: React.FC<RubricBulkSaberSuggestModalProps> = ({
  open, onClose, rubricId, defaultSubjectId, isAdmin, onSaved,
}) => {
  const [subjects, setSubjects] = useState<SubjectLite[]>([]);
  const [subjectId, setSubjectId] = useState<string | undefined>(defaultSubjectId);
  const [saberes, setSaberes] = useState<SaberLite[]>([]);
  const [sections, setSections] = useState<SectionState[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRan, setAiRan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [recalcLoading, setRecalcLoading] = useState(false);
  const isFirstSubjectEffect = useRef(true);

  useEffect(() => {
    if (!open) return;
    // SOLO asignaturas con saberes (evita las ~21 filas duplicadas vacías de cada
    // asignatura). Por defecto la de más saberes, o defaultSubjectId si está en la lista.
    apiClient.get('/rubric-criterion-knowledge/subjects-with-knowledge').then((r) => {
      const list = (r.data || []) as { id: string; name: string; count: number }[];
      setSubjects(list.map((s) => ({ id: s.id, name: `${s.name} (${s.count})`, code: '' })));
      const preferred = (defaultSubjectId && list.some((s) => s.id === defaultSubjectId)) ? defaultSubjectId : list[0]?.id;
      setSubjectId(preferred);
    }).catch(() => {});
    setSections([]); setAiRan(false); setSavedOk(false);
    isFirstSubjectEffect.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rubricId]);

  useEffect(() => {
    if (!subjectId) { setSaberes([]); return; }
    apiClient.get(`/rubric-criterion-knowledge/subjects/${subjectId}/basic-knowledge`)
      .then((r) => setSaberes(r.data || [])).catch(() => setSaberes([]));
    if (isFirstSubjectEffect.current) { isFirstSubjectEffect.current = false; return; }
    // Cambio real de asignatura: los saberes de la anterior no valen; limpiar sugerencias.
    setSections([]); setAiRan(false);
  }, [subjectId]);

  const runAi = async () => {
    if (!subjectId) { message.warning('Elige una asignatura primero'); return; }
    setAiLoading(true);
    try {
      const r = await apiClient.post(`/rubric-criterion-knowledge/rubrics/${rubricId}/suggest-all`, { subjectId });
      const secs: SectionState[] = (r.data?.criteria || []).map((c: any) => ({
        rubricCriterionId: c.rubricCriterionId,
        name: c.name,
        // valor inicial = unión de ya-enlazados + sugeridos (sin duplicar)
        selectedIds: Array.from(new Set([
          ...(c.alreadyLinked || []).map((s: any) => s.id),
          ...(c.suggestions || []).map((s: any) => s.basicKnowledgeId),
        ])),
      }));
      setSections(secs); setAiRan(true);
    } catch { message.error('No se pudieron obtener sugerencias de IA'); }
    finally { setAiLoading(false); }
  };

  const setSectionIds = (rubricCriterionId: string, ids: string[]) =>
    setSections((prev) => prev.map((s) => s.rubricCriterionId === rubricCriterionId ? { ...s, selectedIds: ids } : s));

  const save = async () => {
    setSaving(true);
    try {
      await apiClient.put(`/rubric-criterion-knowledge/rubrics/${rubricId}`, {
        links: sections.map((s) => ({ rubricCriterionId: s.rubricCriterionId, basicKnowledgeIds: s.selectedIds })),
      });
      message.success('Saberes guardados por sección');
      setSavedOk(true);
      onSaved?.();
    } catch { message.error('No se pudieron guardar'); }
    finally { setSaving(false); }
  };

  const recalc = async () => {
    setRecalcLoading(true);
    try {
      const r = await apiClient.post('/work-basic-knowledge-assessment/backfill');
      message.success(`Recalculado (${r.data?.processed ?? 0} calificaciones)`);
    } catch { message.error('No se pudo recalcular'); }
    finally { setRecalcLoading(false); }
  };

  const saberOptions = saberes.map((s) => ({ value: s.id, label: `${s.code ? s.code + ' · ' : ''}${s.title}` }));

  return (
    <Modal open={open} onCancel={onClose} width={720} title="Saberes por sección de la rúbrica"
      footer={[
        <Button key="close" onClick={onClose}>Cerrar</Button>,
        <Button key="save" type="primary" loading={saving} disabled={!aiRan} onClick={save}>Guardar todo</Button>,
      ]}>
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <Space>
          <Typography.Text>Asignatura:</Typography.Text>
          <Select style={{ minWidth: 260 }} placeholder="Asignatura" value={subjectId} onChange={setSubjectId}
            options={subjects.map((s) => ({ value: s.id, label: s.name }))} showSearch optionFilterProp="label" />
          <Button icon={<RobotOutlined />} loading={aiLoading} onClick={runAi} disabled={!subjectId}>
            Sugerir saberes de todas las secciones con IA
          </Button>
        </Space>

        {aiLoading && <Spin tip="Consultando IA para cada sección..." />}

        {aiRan && sections.map((s) => (
          <div key={s.rubricCriterionId}>
            <Typography.Text strong>{s.name}</Typography.Text>
            <Select mode="multiple" style={{ width: '100%', marginTop: 4 }} placeholder="Saberes de esta sección"
              value={s.selectedIds} onChange={(ids) => setSectionIds(s.rubricCriterionId, ids)}
              options={saberOptions} showSearch optionFilterProp="label" />
          </div>
        ))}

        {savedOk && (
          <>
            <Divider style={{ margin: '8px 0' }} />
            <Alert type="info" showIcon
              message="Recalcular calificaciones ya existentes"
              description={isAdmin
                ? 'Vuelve a procesar las calificaciones ya puestas para que reflejen los saberes por sección que acabas de guardar.'
                : 'Las calificaciones NUEVAS ya usarán estos saberes. Para reflejarlos en las calificaciones ya existentes, pide a un administrador que pulse "Recalcular saberes".'}
              action={isAdmin ? <Button size="small" loading={recalcLoading} onClick={recalc}>Recalcular saberes</Button> : undefined}
            />
          </>
        )}
      </Space>
    </Modal>
  );
};

export default RubricBulkSaberSuggestModal;
```

- [ ] **Step 2: Cablear el botón en RubricEditor.tsx**

En `frontend/src/components/rubrics/RubricEditor.tsx`:
- Import: `import RubricBulkSaberSuggestModal from './RubricBulkSaberSuggestModal';`
- Estado: `const [bulkSaberOpen, setBulkSaberOpen] = useState(false);`
- Añadir un botón en la cabecera del editor, con la MISMA condición de visibilidad que el botón "Saberes" por criterio ya existente (solo con rúbrica ya guardada — busca `editingRubric?.id`): un `<Button icon={<RobotOutlined/>} onClick={() => setBulkSaberOpen(true)}>Saberes por IA (toda la rúbrica)</Button>`.
- Renderizar el modal como hermano de `saberModal` (en AMBOS returns del componente, igual que ya se hace con `saberModal`):
  ```tsx
  {editingRubric?.id && (
    <RubricBulkSaberSuggestModal
      open={bulkSaberOpen}
      onClose={() => setBulkSaberOpen(false)}
      rubricId={editingRubric.id}
      defaultSubjectId={/* subjectId de la subjectAssignment de la rúbrica si el editor lo tiene a mano; si no, undefined */ undefined}
      isAdmin={/* pasar el rol admin si el editor lo conoce; si no, false */ false}
      onSaved={() => { /* opcional: recargar criterios/enlaces si el editor los muestra */ }}
    />
  )}
  ```
  Nota para quien ejecute: mira cómo `saberModal` obtiene `defaultSubjectId` (el panel por-criterio ya recibe un `defaultSubjectId`) y reutiliza esa misma fuente aquí. Para `isAdmin`, si el editor no tiene el rol a mano, pásalo como `false` (el profesor verá el texto informativo en vez del botón de recalcular) — no inventes una fuente de rol nueva.

- [ ] **Step 3: Escribir el test del modal**

Crear `frontend/src/components/rubrics/__tests__/RubricBulkSaberSuggestModal.test.tsx`:

```typescript
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RubricBulkSaberSuggestModal from '../RubricBulkSaberSuggestModal';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } };
});

const api = () => (import('@services/apiClient')).then((m) => m.default as any);

describe('RubricBulkSaberSuggestModal', () => {
  beforeEach(async () => {
    const a = await api();
    a.get.mockReset(); a.post.mockReset(); a.put.mockReset();
    a.get.mockImplementation((url: string) => {
      if (url.includes('/subjects-with-knowledge')) return Promise.resolve({ data: [{ id: 'SUBJ1', name: 'Lengua', count: 90 }] });
      if (url.includes('/basic-knowledge')) return Promise.resolve({ data: [{ id: 'K1', code: 'D.1', title: 'Saber 1' }, { id: 'K2', code: 'D.2', title: 'Saber 2' }] });
      return Promise.resolve({ data: [] });
    });
    a.post.mockResolvedValue({ data: { criteria: [
      { rubricCriterionId: 'RC1', name: 'Ortografía', alreadyLinked: [], suggestions: [{ basicKnowledgeId: 'K1', name: 'Saber 1', confidence: 0.9 }] },
    ] } });
    a.put.mockResolvedValue({ data: { saved: 1 } });
  });

  it('sugerir con IA puebla las secciones y guardar todo envía los links correctos', async () => {
    const user = userEvent.setup();
    const a = await api();
    render(<RubricBulkSaberSuggestModal open rubricId="RUB1" defaultSubjectId="SUBJ1" isAdmin onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /Sugerir saberes de todas las secciones con IA/i }));
    await waitFor(() => expect(screen.getByText('Ortografía')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /Guardar todo/i }));
    await waitFor(() => expect(a.put).toHaveBeenCalledWith(
      '/rubric-criterion-knowledge/rubrics/RUB1',
      { links: [{ rubricCriterionId: 'RC1', basicKnowledgeIds: ['K1'] }] },
    ));
  });
});
```

(Nota: si el matcher de `getByRole('button', { name })` da problemas por el bug conocido de happy-dom con antd Button, usa el mismo workaround ya presente en otros tests del repo — `getByRole` en vez de `getByText`; ya está aplicado arriba.)

- [ ] **Step 4: Ejecutar tests + typecheck**

```bash
cd frontend && npx vitest run src/components/rubrics/__tests__/RubricBulkSaberSuggestModal.test.tsx && npx tsc --noEmit 2>&1 | grep -iE "RubricBulkSaberSuggestModal|RubricEditor" || echo "tsc sin errores en estos ficheros"
```

Expected: test en verde; sin errores tsc en los ficheros tocados.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/rubrics/RubricBulkSaberSuggestModal.tsx frontend/src/components/rubrics/RubricEditor.tsx frontend/src/components/rubrics/__tests__/RubricBulkSaberSuggestModal.test.tsx
git commit -m "feat(saberes): modal de etiquetado bulk+IA de saberes por sección en RubricEditor"
```

---

### Task 4: Deploy frontend + verificación E2E

**Files:** Ninguno (deploy + verificación).

- [ ] **Step 1: Deploy backend (Task 3 añadió el endpoint `subjects-with-knowledge`) + frontend**

```bash
# Backend primero (nuevo endpoint):
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
docker logs mw-panel-backend-prod 2>&1 | grep -iE "Mapped.*subjects-with-knowledge|Nest application successfully started"
docker inspect mw-panel-backend-prod --format 'RestartCount={{.RestartCount}}'
# Frontend:
cd /opt/mw-panel/frontend && npm run build && sudo cp -r dist/* /opt/mw-panel/frontend-dist/
grep -o "index-DAYJS-FIX-[0-9]*\.js" /opt/mw-panel/frontend-dist/index.html | head -1
```

Expected: ruta `GET .../subjects-with-knowledge` mapeada; "Nest application successfully started"; RestartCount=0; build frontend OK; index.html apunta a la nueva build.

- [ ] **Step 2: Verificación E2E manual en producción**

1. Como profesor, abrir el editor de la rúbrica de "Lengua tema 1", pulsar "Saberes por IA (toda la rúbrica)".
2. Confirmar asignatura = Lengua, pulsar "Sugerir saberes de todas las secciones con IA" → aparecen las 5 secciones con saberes sugeridos.
3. Ajustar alguna sección (quitar/añadir un saber), pulsar "Guardar todo".
4. Confirmar en BD que `rubric_criterion_basic_knowledge` deja de estar vacía:
   ```bash
   docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "SELECT \"rubricCriterionId\", count(*) FROM rubric_criterion_basic_knowledge WHERE status='confirmed' GROUP BY \"rubricCriterionId\";"
   ```
5. Como admin, pulsar "Recalcular saberes" en el aviso post-guardado (o llamar al endpoint de backfill).
6. Confirmar que los saberes de un alumno de esa tarea pasan a DIFERENCIARSE por sección (no todos iguales) según la puntuación de cada criterio de la rúbrica:
   ```bash
   docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "SELECT wbka.\"levelValue\", count(*) FROM work_basic_knowledge_assessments wbka WHERE wbka.\"workId\"='68db9f83-320a-42e1-9a06-921f189d9212' AND wbka.\"studentId\"='9e3df700-2586-4dec-9361-08e2bff92604' GROUP BY wbka.\"levelValue\";"
   ```
   Expected: más de un `levelValue` distinto (antes todos iguales) si las secciones tienen puntuaciones dispares.

- [ ] **Step 3: Actualizar memoria**

Actualizar `project_saberes_auto_evaluacion_futuro.md`: etiquetado bulk+IA desplegado, con fecha; y anotar que ya se puede poblar la granularidad de forma ágil.
