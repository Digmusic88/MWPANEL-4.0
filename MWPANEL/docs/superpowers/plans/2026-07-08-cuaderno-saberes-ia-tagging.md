# Etiquetado de saberes con sugerencia de IA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add AI-assisted saber (basic knowledge) suggestion to the existing criteria-tagging feature, reading rubric content when the work item is rubric-graded, and expose a general (not per-student) tagging entry point on both Tareas (Cuaderno → Trabajos) and Actividades.

**Architecture:** Extract the inline criteria-tagging block currently living in `WorkSaberDrawer.tsx` into a new standalone `SaberTaggingPanel.tsx` component, add an AI-suggest button to it (reusing the existing `POST /criterion-knowledge/work-tagging/suggest` endpoint, which already accepts an optional `rubricText` field), and mount that same component from three places: the existing drawer (now delegating to it), a new "Saberes" row action in `TrabajosTab.tsx`, and a new "Saberes" row action in `ActivitiesPage.tsx`. `CreateWorkModal.tsx`'s pre-existing (pre-creation) AI-assist gets the same `rubricText` treatment inline, since there's no persisted work item yet to hand to the shared panel.

**Tech Stack:** React 18 + TypeScript, Ant Design, Vitest + Testing Library, existing `apiClient` (axios), existing `useTaskRubrics` hook.

## Global Constraints

- Zero backend changes. `POST /criterion-knowledge/work-tagging/suggest` already accepts `{ subjectAssignmentId, description?, rubricText? }` — confirmed in `criterion-knowledge.controller.ts:78` and `criterion-knowledge/dto/work-tagging.dto.ts`.
- Reuse the existing "Descripción" field as the AI's text input — no new description field is added anywhere (per spec decision #2).
- When a work item's `valuationType === 'rubric'` and it has a `rubricId`, the rubric's content is fetched and included automatically — no checkbox, no extra step (per spec decision #3).
- Both `tasks` (`workSource: 'task'`) and `activities` (`workSource: 'activity'`) are in scope (per spec decision #4).
- The DTO field for task notes remains `teachernotes` (lowercase) — irrelevant to this plan (no task touches that field), noted here only because it is a known landmine in this codebase's `tasks` module.
- Full spec: `docs/superpowers/specs/2026-07-08-cuaderno-saberes-ia-tagging-design.md`.

---

### Task 1: `buildRubricText` util

**Files:**
- Create: `frontend/src/utils/rubricText.ts`
- Test: `frontend/src/utils/__tests__/rubricText.test.ts`

**Interfaces:**
- Consumes: `Rubric` type from `frontend/src/hooks/useTaskRubrics.ts` (`{id, name, description, maxScore, criteria: {id,name,description,weight,order}[], levels, cells}`).
- Produces: `export function buildRubricText(rubric: Rubric): string` — used by Task 2 (`SaberTaggingPanel.tsx`) and Task 6 (`CreateWorkModal.tsx`).

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/utils/__tests__/rubricText.test.ts
import { describe, it, expect } from 'vitest';
import { buildRubricText } from '../rubricText';
import type { Rubric } from '../../hooks/useTaskRubrics';

const baseRubric: Rubric = {
  id: 'r-1',
  name: 'Rúbrica de redacción',
  description: 'Evalúa la calidad de la redacción argumentativa',
  maxScore: 10,
  criteria: [
    { id: 'c-2', name: 'Ortografía', description: 'Uso correcto de ortografía y puntuación', weight: 1, order: 2 },
    { id: 'c-1', name: 'Argumentación', description: 'Coherencia y solidez de los argumentos', weight: 1, order: 1 },
  ],
  levels: [],
  cells: [],
};

describe('buildRubricText', () => {
  it('incluye nombre, descripción y criterios ordenados por order', () => {
    const text = buildRubricText(baseRubric);
    expect(text).toContain('Rúbrica de redacción');
    expect(text).toContain('Evalúa la calidad de la redacción argumentativa');
    expect(text).toContain('Argumentación: Coherencia y solidez de los argumentos');
    expect(text).toContain('Ortografía: Uso correcto de ortografía y puntuación');
    // orden: Argumentación (order 1) debe aparecer antes que Ortografía (order 2)
    expect(text.indexOf('Argumentación')).toBeLessThan(text.indexOf('Ortografía'));
  });

  it('funciona sin descripción de rúbrica', () => {
    const text = buildRubricText({ ...baseRubric, description: '' });
    expect(text).toContain('Rúbrica de redacción');
    expect(text).toContain('Argumentación');
  });

  it('funciona sin criterios', () => {
    const text = buildRubricText({ ...baseRubric, criteria: [] });
    expect(text).toBe('Rúbrica de redacción\nEvalúa la calidad de la redacción argumentativa');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/utils/__tests__/rubricText.test.ts`
Expected: FAIL with "Cannot find module '../rubricText'" (or similar — the file does not exist yet).

- [ ] **Step 3: Write minimal implementation**

```typescript
// frontend/src/utils/rubricText.ts
import type { Rubric } from '../hooks/useTaskRubrics';

export function buildRubricText(rubric: Rubric): string {
  const header = [rubric.name, rubric.description].filter(Boolean);
  const criteriaLines = (rubric.criteria || [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((c) => `${c.name}: ${c.description}`.trim());
  return [...header, ...criteriaLines].join('\n');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/utils/__tests__/rubricText.test.ts`
Expected: PASS (3/3 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/utils/rubricText.ts frontend/src/utils/__tests__/rubricText.test.ts
git commit -m "feat(cuaderno): buildRubricText util para serializar rúbricas a texto"
```

---

### Task 2: `SaberTaggingPanel.tsx` — panel compartido con asistente de IA

**Files:**
- Create: `frontend/src/components/teacher/SaberTaggingPanel.tsx`
- Test: `frontend/src/components/teacher/__tests__/SaberTaggingPanel.test.tsx`

**Interfaces:**
- Consumes: `buildRubricText` (Task 1); `useTaskRubrics` hook (`getRubric(rubricId): Promise<Rubric | null>`, already exists at `frontend/src/hooks/useTaskRubrics.ts`); `apiClient` default export (`get`, `patch`, `post`); existing endpoints `GET /criterion-assessment/applicable?subjectAssignmentId=`, `GET /tasks/:id` / `GET /activities/:id` (both return `evaluationCriteria: {id}[]`, `description`, `valuationType`, `rubricId`), `PATCH /tasks/:id` / `PATCH /activities/:id` with `{criterionIds: string[]}`, `POST /criterion-knowledge/work-tagging/suggest` with `{subjectAssignmentId, description?, rubricText?}` returning `{suggestions: {basicKnowledgeId, code?, name, criterionIds: string[], confidence: number}[]}`.
- Produces:
  ```typescript
  export interface SaberTaggingPanelProps {
    workId: string;
    workSource: 'task' | 'activity';
    subjectAssignmentId: string;
    description?: string;
    valuationType: string;
    rubricId?: string | null;
    onSaved?: () => void;
  }
  export default function SaberTaggingPanel(props: SaberTaggingPanelProps): JSX.Element
  ```
  Used by Task 3 (`WorkSaberDrawer.tsx`), Task 4 (`TrabajosTab.tsx`), Task 5 (`ActivitiesPage.tsx`).

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/components/teacher/__tests__/SaberTaggingPanel.test.tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaberTaggingPanel from '../SaberTaggingPanel';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const mockGetRubric = vi.fn();
vi.mock('../../../hooks/useTaskRubrics', () => ({
  default: () => ({ getRubric: mockGetRubric }),
}));

const CRITERIA_RES = {
  data: {
    groups: [
      { specificCompetency: { id: 'sc-1', code: 'SC1', name: 'Comp 1' }, criteria: [
        { id: 'crit-1', code: 'C1', description: 'Criterio uno' },
        { id: 'crit-2', code: 'C2', description: 'Criterio dos' },
      ] },
    ],
  },
};

describe('SaberTaggingPanel', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.patch.mockReset();
    apiClient.post.mockReset();
    mockGetRubric.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url.startsWith('/criterion-assessment/applicable')) return Promise.resolve(CRITERIA_RES);
      if (url === '/tasks/task-1') return Promise.resolve({ data: { evaluationCriteria: [{ id: 'crit-1' }] } });
      return Promise.resolve({ data: {} });
    });
  });

  it('precarga los criterios ya etiquetados del trabajo', async () => {
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción sobre el clima" valuationType="score" />,
    );
    await screen.findByText('C1 · Criterio uno');
    expect(screen.getByText('Guardar criterios')).toBeInTheDocument();
  });

  it('sin rúbrica: "Sugerir con IA" manda solo description, sin rubricText', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: { suggestions: [] } });
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción sobre el clima" valuationType="score" />,
    );
    await screen.findByText('C1 · Criterio uno');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(
      '/criterion-knowledge/work-tagging/suggest',
      { subjectAssignmentId: 'sa-1', description: 'Redacción sobre el clima' },
    ));
    expect(mockGetRubric).not.toHaveBeenCalled();
  });

  it('con rúbrica: "Sugerir con IA" obtiene la rúbrica y manda rubricText además de description', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    mockGetRubric.mockResolvedValue({
      id: 'rub-1', name: 'Rúbrica X', description: 'Desc rúbrica', maxScore: 10,
      criteria: [{ id: 'c-1', name: 'Crit A', description: 'Desc A', weight: 1, order: 1 }],
      levels: [], cells: [],
    });
    apiClient.post.mockResolvedValue({ data: { suggestions: [
      { basicKnowledgeId: 'bk-1', code: 'S1', name: 'Saber uno', criterionIds: ['crit-1'], confidence: 0.8 },
    ] } });
    render(
      <SaberTaggingPanel workId="task-1" workSource="task" subjectAssignmentId="sa-1"
        description="Redacción" valuationType="rubric" rubricId="rub-1" />,
    );
    await screen.findByText('C1 · Criterio uno');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(mockGetRubric).toHaveBeenCalledWith('rub-1'));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(
      '/criterion-knowledge/work-tagging/suggest',
      { subjectAssignmentId: 'sa-1', description: 'Redacción', rubricText: 'Rúbrica X\nDesc rúbrica\nCrit A: Desc A' },
    ));
    await screen.findByText(/Saber uno/);
  });

  it('guardar criterios llama a PATCH con el endpoint correcto según workSource', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.patch.mockResolvedValue({ data: {} });
    render(
      <SaberTaggingPanel workId="act-1" workSource="activity" subjectAssignmentId="sa-1"
        description="d" valuationType="emoji" onSaved={vi.fn()} />,
    );
    await screen.findByText('C1 · Criterio uno');
    await user.click(screen.getByRole('button', { name: /Guardar criterios/i }));
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/activities/act-1', { criterionIds: [] }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/SaberTaggingPanel.test.tsx`
Expected: FAIL with "Cannot find module '../SaberTaggingPanel'"

- [ ] **Step 3: Write minimal implementation**

```tsx
// frontend/src/components/teacher/SaberTaggingPanel.tsx
import React, { useEffect, useState } from 'react';
import { Select, Space, Spin, Button, message, Checkbox, Tag, Typography, Empty } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';
import useTaskRubrics from '../../hooks/useTaskRubrics';
import { buildRubricText } from '../../utils/rubricText';

interface CriteriaGroup {
  specificCompetency: { id: string; code: string; name: string };
  criteria: Array<{ id: string; code: string; description: string }>;
}

interface AiSuggestion {
  basicKnowledgeId: string;
  code?: string;
  name: string;
  criterionIds: string[];
  confidence: number;
}

export interface SaberTaggingPanelProps {
  workId: string;
  workSource: 'task' | 'activity';
  subjectAssignmentId: string;
  description?: string;
  valuationType: string;
  rubricId?: string | null;
  onSaved?: () => void;
}

const SaberTaggingPanel: React.FC<SaberTaggingPanelProps> = ({
  workId, workSource, subjectAssignmentId, description, valuationType, rubricId, onSaved,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [criteriaGroups, setCriteriaGroups] = useState<CriteriaGroup[]>([]);
  const [selectedCriterionIds, setSelectedCriterionIds] = useState<string[]>([]);
  const { getRubric } = useTaskRubrics();

  const [aiLoading, setAiLoading] = useState(false);
  const [aiRan, setAiRan] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[]>([]);
  const [aiChecked, setAiChecked] = useState<Record<string, boolean>>({});

  const workEndpoint = () => (workSource === 'activity' ? `/activities/${workId}` : `/tasks/${workId}`);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiClient.get('/criterion-assessment/applicable', { params: { subjectAssignmentId } }),
      apiClient.get(workEndpoint()),
    ])
      .then(([criteriaRes, workRes]) => {
        setCriteriaGroups(criteriaRes.data?.groups || []);
        setSelectedCriterionIds((workRes.data?.evaluationCriteria || []).map((c: any) => c.id));
      })
      .catch(() => {
        setCriteriaGroups([]);
        message.error('No se pudieron cargar los criterios');
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId, workSource, subjectAssignmentId]);

  const runAiAnalyze = async () => {
    setAiLoading(true);
    setAiRan(true);
    try {
      let rubricText: string | undefined;
      if (valuationType === 'rubric' && rubricId) {
        const rubric = await getRubric(rubricId);
        if (rubric) rubricText = buildRubricText(rubric);
      }
      if (!description && !rubricText) {
        message.warning('No hay descripción ni rúbrica para analizar');
        return;
      }
      const r = await apiClient.post('/criterion-knowledge/work-tagging/suggest', {
        subjectAssignmentId,
        description,
        ...(rubricText && { rubricText }),
      });
      const sugg: AiSuggestion[] = r.data.suggestions || [];
      setAiSuggestions(sugg);
      setAiChecked(Object.fromEntries(sugg.map((s) => [s.basicKnowledgeId, s.confidence >= 0.4])));
    } catch (e) {
      console.error('runAiAnalyze failed', e);
      message.error('No se pudo analizar con IA');
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiTagging = () => {
    const critIds = new Set<string>(selectedCriterionIds);
    aiSuggestions.filter((s) => aiChecked[s.basicKnowledgeId]).forEach((s) => s.criterionIds.forEach((c) => critIds.add(c)));
    setSelectedCriterionIds(Array.from(critIds));
    message.success('Criterios precargados desde la IA — revísalos abajo');
  };

  const saveTagging = async () => {
    setSaving(true);
    try {
      await apiClient.patch(workEndpoint(), { criterionIds: selectedCriterionIds });
      message.success('Criterios etiquetados');
      onSaved?.();
    } catch {
      message.error('No se pudieron guardar los criterios');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin />;

  return (
    <div>
      <div style={{ marginBottom: 12, padding: 12, background: '#fafafa', borderRadius: 8 }}>
        <Space style={{ marginBottom: 8 }}>
          <RobotOutlined />
          <Typography.Text strong>Asistente IA de saberes</Typography.Text>
          <Button size="small" loading={aiLoading} onClick={runAiAnalyze}>Sugerir con IA</Button>
        </Space>
        {aiRan && !aiLoading && aiSuggestions.length === 0 && (
          <Empty
            description="La IA no encontró saberes relacionados; puedes etiquetar manualmente"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        )}
        {aiSuggestions.length > 0 && (
          <div>
            {aiSuggestions.map((s) => (
              <div key={s.basicKnowledgeId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Checkbox
                  checked={!!aiChecked[s.basicKnowledgeId]}
                  onChange={(e) => setAiChecked((m) => ({ ...m, [s.basicKnowledgeId]: e.target.checked }))}
                />
                <Typography.Text>{s.code ? `${s.code} · ` : ''}{s.name}</Typography.Text>
                <Tag color={s.confidence >= 0.6 ? 'green' : s.confidence >= 0.4 ? 'gold' : 'default'}>
                  {Math.round(s.confidence * 100)}%
                </Tag>
              </div>
            ))}
            <Button size="small" type="primary" ghost onClick={applyAiTagging} style={{ marginTop: 6 }}>
              Confirmar y precargar criterios
            </Button>
          </div>
        )}
      </div>

      <Select
        mode="multiple"
        allowClear
        style={{ width: '100%' }}
        placeholder="Selecciona los criterios que trabaja este trabajo"
        optionFilterProp="label"
        value={selectedCriterionIds}
        onChange={setSelectedCriterionIds}
        options={criteriaGroups.flatMap((g) => g.criteria.map((c) => ({
          label: `${c.code} · ${c.description}`,
          value: c.id,
        })))}
      />
      <Space style={{ marginTop: 8 }}>
        <Button size="small" type="primary" loading={saving} onClick={saveTagging}>Guardar criterios</Button>
      </Space>
    </div>
  );
};

export default SaberTaggingPanel;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/SaberTaggingPanel.test.tsx`
Expected: PASS (4/4 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/teacher/SaberTaggingPanel.tsx frontend/src/components/teacher/__tests__/SaberTaggingPanel.test.tsx
git commit -m "feat(cuaderno): SaberTaggingPanel con asistente de IA (lee rúbrica cuando aplica)"
```

---

### Task 3: `WorkSaberDrawer.tsx` — delegar en `SaberTaggingPanel`

**Files:**
- Modify: `frontend/src/components/teacher/WorkSaberDrawer.tsx` (full file, ~135 lines today)
- Test: `frontend/src/components/teacher/__tests__/WorkSaberDrawer.test.tsx` (new — no test file exists for this component today)

**Interfaces:**
- Consumes: `SaberTaggingPanel` (Task 2) with props `{workId, workSource, subjectAssignmentId, description, valuationType, rubricId, onSaved}`; existing `workSaberService.getCell`/`bulk` (unchanged); `apiClient.get(workEndpoint())` (unchanged call, now used only to read `description`/`valuationType`/`rubricId` instead of also fetching criteria — the criteria fetch is now `SaberTaggingPanel`'s own responsibility).
- Produces: no new exports — `WorkSaberDrawer` keeps its existing default export and `Props` shape unchanged (`{open, onClose, work, student}`).

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/components/teacher/__tests__/WorkSaberDrawer.test.tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WorkSaberDrawer from '../WorkSaberDrawer';

// WorkSaberDrawer.tsx imports apiClient via relative path (../../services/apiClient),
// not the @services alias — mock that same relative path here (one level deeper,
// from __tests__/, it's ../../../services/apiClient).
vi.mock('../../../services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});
vi.mock('../../../services/workSaberService', () => ({
  workSaberService: {
    getCell: vi.fn().mockResolvedValue({ saberes: [], marks: {}, subjectAssignmentId: 'sa-1' }),
    bulk: vi.fn(),
  },
}));

const saberTaggingPanelSpy = vi.fn();
vi.mock('../SaberTaggingPanel', () => ({
  default: (props: any) => { saberTaggingPanelSpy(props); return <div data-testid="saber-tagging-panel" />; },
}));

describe('WorkSaberDrawer', () => {
  beforeEach(async () => {
    const apiClient = (await import('../../../services/apiClient')).default as any;
    apiClient.get.mockReset();
    saberTaggingPanelSpy.mockReset();
    apiClient.get.mockResolvedValue({ data: { description: 'Desc del trabajo', valuationType: 'rubric', rubricId: 'rub-9' } });
  });

  it('el botón "Etiquetar criterios ahora" monta SaberTaggingPanel con los props correctos', async () => {
    const user = userEvent.setup();
    render(
      <WorkSaberDrawer
        open
        onClose={vi.fn()}
        work={{ id: 'task-1', source: 'task', name: 'Redacción' }}
        student={{ id: 'stu-1', name: 'Ana' }}
      />,
    );
    await screen.findByText('Etiquetar criterios ahora');
    await user.click(screen.getByText('Etiquetar criterios ahora'));
    await waitFor(() => expect(screen.getByTestId('saber-tagging-panel')).toBeInTheDocument());
    expect(saberTaggingPanelSpy).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'task-1',
      workSource: 'task',
      subjectAssignmentId: 'sa-1',
      description: 'Desc del trabajo',
      valuationType: 'rubric',
      rubricId: 'rub-9',
    }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/WorkSaberDrawer.test.tsx`
Expected: FAIL — `saberTaggingPanelSpy` never called / `saber-tagging-panel` testid not found, because `WorkSaberDrawer` still has its own inline `Select` instead of mounting `SaberTaggingPanel`.

- [ ] **Step 3: Write minimal implementation**

Replace the full contents of `frontend/src/components/teacher/WorkSaberDrawer.tsx` with:

```tsx
import React, { useEffect, useState } from 'react';
import { Drawer, Segmented, Spin, Empty, Button, message, Typography } from 'antd';
import apiClient from '../../services/apiClient';
import { workSaberService, ThreeState, WorkSaber } from '../../services/workSaberService';
import SaberTaggingPanel from './SaberTaggingPanel';

const STATE_OPTIONS = [
  { label: 'No', value: 'NOT_ACHIEVED' }, { label: 'Proc', value: 'IN_PROGRESS' }, { label: 'Alc', value: 'ACHIEVED' },
];

interface Props { open: boolean; onClose: () => void; work: { id: string; source: string; name: string } | null; student: { id: string; name: string } | null; }

interface WorkMeta { description?: string; valuationType: string; rubricId?: string | null; }

const WorkSaberDrawer: React.FC<Props> = ({ open, onClose, work, student }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saberes, setSaberes] = useState<WorkSaber[]>([]);
  const [marks, setMarks] = useState<Record<string, ThreeState>>({});
  const [subjectAssignmentId, setSubjectAssignmentId] = useState<string | null>(null);

  // Etiquetado de criterios del trabajo — reutilizable en cualquier momento
  // (antes solo era posible al crear el trabajo, dejando la asociación como
  // callejón sin salida una vez evaluado). Delegado en SaberTaggingPanel, que
  // además ofrece sugerencia por IA.
  const [tagging, setTagging] = useState(false);
  const [taggingMetaLoading, setTaggingMetaLoading] = useState(false);
  const [workMeta, setWorkMeta] = useState<WorkMeta | null>(null);

  const loadCell = () => {
    if (!work || !student) return;
    setLoading(true);
    workSaberService.getCell(work.id, work.source, student.id)
      .then((c) => { setSaberes(c.saberes || []); setMarks(c.marks || {}); setSubjectAssignmentId(c.subjectAssignmentId); })
      .catch(() => message.error('No se pudieron cargar los saberes'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open) { setTagging(false); return; }
    loadCell();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, work, student]);

  const save = async () => {
    if (!work || !student) return;
    setSaving(true);
    try {
      const payload = Object.entries(marks).map(([basicKnowledgeId, levelValue]) => ({ basicKnowledgeId, levelValue }));
      const res = await workSaberService.bulk(work.id, work.source, student.id, payload);
      if (res.saved === 0 && payload.length > 0) {
        message.warning('No se guardó: la fecha del trabajo no cae en ningún trimestre configurado.');
      } else {
        message.success(`Guardado (${res.saved} saberes, ${res.derived} criterios derivados)`);
        onClose();
      }
    } catch { message.error('No se pudo guardar'); } finally { setSaving(false); }
  };

  const workEndpoint = () => (work!.source === 'activity' ? `/activities/${work!.id}` : `/tasks/${work!.id}`);

  const openTagging = async () => {
    if (!work || !subjectAssignmentId) { message.warning('No se pudo determinar la asignatura de este trabajo'); return; }
    setTagging(true);
    setTaggingMetaLoading(true);
    try {
      const workRes = await apiClient.get(workEndpoint());
      setWorkMeta({
        description: workRes.data?.description,
        valuationType: workRes.data?.valuationType,
        rubricId: workRes.data?.rubricId,
      });
    } catch {
      setWorkMeta(null);
      message.error('No se pudo cargar el trabajo');
    } finally {
      setTaggingMetaLoading(false);
    }
  };

  return (
    <Drawer open={open} onClose={onClose} width={420}
      title={work && student ? `${student.name} · ${work.name}` : 'Saberes'}
      extra={<Button type="primary" loading={saving} disabled={!saberes.length} onClick={save}>Guardar</Button>}>
      {loading ? <Spin /> : (
        <>
          {!saberes.length ? (
            <Empty description="Sin saberes asociados. Etiqueta criterios en el trabajo o usa el asistente IA." />
          ) : (
            saberes.map((s) => (
              <div key={s.id} style={{ marginBottom: 14 }}>
                <Typography.Text>{s.code ? `${s.code} · ` : ''}{s.name}</Typography.Text>
                <div style={{ marginTop: 4 }}>
                  <Segmented size="small" options={STATE_OPTIONS} value={marks[s.id]}
                    onChange={(v) => setMarks((m) => ({ ...m, [s.id]: v as ThreeState }))} />
                </div>
              </div>
            ))
          )}

          {!tagging ? (
            <Button size="small" style={{ marginTop: 12 }} onClick={openTagging}>
              {saberes.length ? 'Editar criterios etiquetados' : 'Etiquetar criterios ahora'}
            </Button>
          ) : (
            <div style={{ marginTop: 16, borderTop: '1px solid #f0f0f0', paddingTop: 12 }}>
              <Typography.Text strong>Criterios de evaluación</Typography.Text>
              <div style={{ marginTop: 8 }}>
                {taggingMetaLoading || !workMeta ? <Spin /> : (
                  <SaberTaggingPanel
                    key={work!.id}
                    workId={work!.id}
                    workSource={work!.source as 'task' | 'activity'}
                    subjectAssignmentId={subjectAssignmentId!}
                    description={workMeta.description}
                    valuationType={workMeta.valuationType}
                    rubricId={workMeta.rubricId}
                    onSaved={() => { setTagging(false); loadCell(); }}
                  />
                )}
              </div>
              <Button size="small" style={{ marginTop: 8 }} onClick={() => setTagging(false)}>Cancelar</Button>
            </div>
          )}
        </>
      )}
    </Drawer>
  );
};

export default WorkSaberDrawer;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/WorkSaberDrawer.test.tsx`
Expected: PASS (1/1 test)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/teacher/WorkSaberDrawer.tsx frontend/src/components/teacher/__tests__/WorkSaberDrawer.test.tsx
git commit -m "refactor(cuaderno): WorkSaberDrawer delega el etiquetado en SaberTaggingPanel"
```

---

### Task 4: `TrabajosTab.tsx` — botón general "Saberes"

**Files:**
- Modify: `frontend/src/components/teacher/TrabajosTab.tsx`
- Test: `frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx`

**Interfaces:**
- Consumes: `SaberTaggingPanel` (Task 2); existing `TaskRow` interface already has `description?`, `valuationType`, `rubricId?` — no interface change needed; existing `subjectAssignmentId` prop of `TrabajosTab`.
- Produces: no new exports.

- [ ] **Step 1: Write the failing test**

Add this test to the existing `describe('TrabajosTab', ...)` block in `frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx` (after the last existing `it(...)`, before the closing `});`):

```typescript
  it('el botón Saberes de una fila abre el panel de etiquetado con los props correctos', async () => {
    const user = userEvent.setup();
    render(<TrabajosTab subjectAssignmentId="sa-1" />);
    const row = (await screen.findByText('Redacción')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Saberes/i }));
    await waitFor(() => expect(screen.getByText('Guardar criterios')).toBeInTheDocument());
  });
```

This test relies on `apiClient.get` already being mocked (top of the file) to also answer `/criterion-assessment/applicable` and `/tasks/t2` — add these branches to the existing `beforeEach`'s `apiClient.get.mockImplementation`:

```typescript
    apiClient.get.mockImplementation((url: string) => {
      if (url.startsWith('/tasks/teacher/my-tasks')) return Promise.resolve(tasksPayload);
      if (url.startsWith('/criterion-assessment/applicable')) return Promise.resolve({ data: { groups: [] } });
      if (url === '/tasks/t2') return Promise.resolve({ data: { evaluationCriteria: [] } });
      return Promise.resolve({ data: [] });
    });
```

(This replaces the existing `apiClient.get.mockImplementation` block in the file's `beforeEach` — same function, two new `if` branches added before the final `return`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/TrabajosTab.test.tsx`
Expected: FAIL — no button named "Saberes" exists yet in the row.

- [ ] **Step 3: Write minimal implementation**

In `frontend/src/components/teacher/TrabajosTab.tsx`:

Add the import (below the existing `EditTaskModal` import):
```typescript
import SaberTaggingPanel from './SaberTaggingPanel';
```

Add `BulbOutlined` to the existing icon import line:
```typescript
import { ReloadOutlined, PlusOutlined, EditOutlined, PaperClipOutlined, FileTextOutlined, SendOutlined, StopOutlined, DeleteOutlined, BulbOutlined } from '@ant-design/icons';
```

Add new state (next to the other modal-related `useState` calls):
```typescript
  const [saberTask, setSaberTask] = useState<TaskRow | null>(null);
```

In the `columns` array's "Acciones" `render`, add a new button right after the "Rúbrica" button block (before the "Publicar" block):
```tsx
          <Button size="small" icon={<BulbOutlined />} onClick={() => setSaberTask(r)}>
            Saberes
          </Button>
```

Add a new `Modal` right after the existing "Rúbrica" `Modal` (before the closing `</div>` of the component):
```tsx
      <Modal
        title={`Saberes básicos - ${saberTask?.title || 'Tarea'}`}
        open={!!saberTask}
        onCancel={() => setSaberTask(null)}
        footer={null}
        width={640}
      >
        {saberTask && (
          <SaberTaggingPanel
            key={saberTask.id}
            workId={saberTask.id}
            workSource="task"
            subjectAssignmentId={subjectAssignmentId}
            description={saberTask.description}
            valuationType={saberTask.valuationType}
            rubricId={saberTask.rubricId}
            onSaved={() => { message.success('Saberes actualizados'); setSaberTask(null); fetchAll(); }}
          />
        )}
      </Modal>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/TrabajosTab.test.tsx`
Expected: PASS (all tests, including the new one)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/teacher/TrabajosTab.tsx frontend/src/components/teacher/__tests__/TrabajosTab.test.tsx
git commit -m "feat(cuaderno): botón Saberes en Trabajos, acceso general al etiquetado + IA"
```

---

### Task 5: `ActivitiesPage.tsx` — botón "Saberes" equivalente

**Files:**
- Modify: `frontend/src/pages/teacher/ActivitiesPage.tsx`
- Test: `frontend/src/pages/teacher/__tests__/ActivitiesPage.test.tsx` (new — no test file exists for this page today)

**Interfaces:**
- Consumes: `SaberTaggingPanel` (Task 2).
- Produces: `Activity` interface (this file) gains a required `subjectAssignmentId: string` field — no other file reads this interface, so this is safe.

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/pages/teacher/__tests__/ActivitiesPage.test.tsx
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ActivitiesPage from '../ActivitiesPage';

// ActivitiesPage.tsx imports apiClient via the @services alias.
vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('../../../hooks/useRubrics', () => ({
  useRubrics: () => ({ rubrics: [], fetchRubrics: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const saberTaggingPanelSpy = vi.fn();
vi.mock('../../../components/teacher/SaberTaggingPanel', () => ({
  default: (props: any) => { saberTaggingPanelSpy(props); return <div data-testid="saber-tagging-panel" />; },
}));

const ACTIVITIES = [
  {
    id: 'act-1', name: 'Actividad de aula', description: 'Trabajo en grupo', assignedDate: '2026-06-20T00:00:00.000Z',
    valuationType: 'emoji', notifyFamilies: true, isActive: true, createdAt: '2026-06-01T00:00:00.000Z',
    classGroup: { id: 'cg-1', name: '3º A' }, assessments: [], subjectAssignmentId: 'sa-7', rubricId: undefined,
  },
];

describe('ActivitiesPage', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    saberTaggingPanelSpy.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url === '/activities') return Promise.resolve({ data: ACTIVITIES });
      if (url === '/activities/summary') return Promise.resolve({ data: {} });
      if (url === '/activities/teacher/subject-assignments' || url === '/subjects/my-assignments') return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
  });

  it('el botón Saberes de una fila abre SaberTaggingPanel con workSource activity y el subjectAssignmentId de la fila', async () => {
    const user = userEvent.setup();
    render(<ActivitiesPage />);
    // viewMode por defecto es 'subjects' (tarjetas por asignatura, sin tabla) —
    // hay que cambiar a la vista "Lista" para que se renderice la tabla con las filas.
    await user.click(screen.getByText('Lista'));
    const row = (await screen.findByText('Actividad de aula')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /Saberes/i }));
    await waitFor(() => expect(screen.getByTestId('saber-tagging-panel')).toBeInTheDocument());
    expect(saberTaggingPanelSpy).toHaveBeenCalledWith(expect.objectContaining({
      workId: 'act-1',
      workSource: 'activity',
      subjectAssignmentId: 'sa-7',
      description: 'Trabajo en grupo',
      valuationType: 'emoji',
    }));
  });
});
```

Note: switching to "Lista" triggers `fetchActivities` (`GET /activities`) and `fetchClassGroups`
(`GET /class-groups/my-classes`) via the component's `viewMode`-keyed `useEffect` — both already
fall through to the mock's final catch-all branch (`class-groups/my-classes` isn't matched by
name, so it returns `{ data: [] }`, which is a valid empty list for that selector).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/pages/teacher/__tests__/ActivitiesPage.test.tsx`
Expected: FAIL — no button named "Saberes" exists in the row yet.

- [ ] **Step 3: Write minimal implementation**

In `frontend/src/pages/teacher/ActivitiesPage.tsx`:

Add `subjectAssignmentId: string` to the `Activity` interface (after the `id: string` line, ~line 66):
```typescript
interface Activity {
  id: string
  subjectAssignmentId: string
  name: string
  description?: string
  ...
```

Add `BulbOutlined` to the icon import block (~line 34-52):
```typescript
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  EyeOutlined,
  BookOutlined,
  TrophyOutlined,
  SmileOutlined,
  MehOutlined,
  FrownOutlined,
  CalendarOutlined,
  QuestionCircleOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  BarChartOutlined,
  TeamOutlined,
  CopyOutlined,
  BulbOutlined,
} from '@ant-design/icons'
```

Add the import for the new panel (below the existing `RubricAssessment` import, ~line 57):
```typescript
import SaberTaggingPanel from '../../components/teacher/SaberTaggingPanel'
```

Add new state next to `selectedActivity` (~line 191):
```typescript
  const [saberModalVisible, setSaberModalVisible] = useState(false)
```

Add an `openSaberModal` function next to `openStatisticsModal` (~line 620):
```typescript
  const openSaberModal = (activity: Activity) => {
    setSelectedActivity(activity)
    setSaberModalVisible(true)
  }
```

In the `columns` array's "Acciones" `render`, add a new button right before the "Duplicar" `Tooltip` block (~line 727):
```tsx
          <Tooltip title="Saberes">
            <Button
              type="text"
              icon={<BulbOutlined />}
              onClick={() => openSaberModal(record)}
            />
          </Tooltip>
```

Add a new `Modal` right after the last existing `</Modal>` in the file (immediately before the closing `</div>` that ends the component's JSX, at the very end of the file):
```tsx
      <Modal
        title={`Saberes básicos - ${selectedActivity?.name || 'Actividad'}`}
        open={saberModalVisible}
        onCancel={() => setSaberModalVisible(false)}
        footer={null}
        width={640}
        destroyOnClose
      >
        {selectedActivity && (
          <SaberTaggingPanel
            key={selectedActivity.id}
            workId={selectedActivity.id}
            workSource="activity"
            subjectAssignmentId={selectedActivity.subjectAssignmentId}
            description={selectedActivity.description}
            valuationType={selectedActivity.valuationType}
            rubricId={selectedActivity.rubricId}
            onSaved={() => {
              message.success('Saberes actualizados')
              setSaberModalVisible(false)
              if (viewMode === 'subjects' && selectedSubjectId) {
                fetchSubjectActivities(selectedSubjectId)
              } else {
                fetchActivities()
              }
            }}
          />
        )}
      </Modal>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/pages/teacher/__tests__/ActivitiesPage.test.tsx`
Expected: PASS (1/1 test)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/teacher/ActivitiesPage.tsx frontend/src/pages/teacher/__tests__/ActivitiesPage.test.tsx
git commit -m "feat(cuaderno): botón Saberes en Actividades, mismo acceso general que Trabajos"
```

---

### Task 6: `CreateWorkModal.tsx` — IA lee la rúbrica también al crear

**Files:**
- Modify: `frontend/src/components/teacher/CreateWorkModal.tsx`
- Test: `frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx`

**Interfaces:**
- Consumes: `buildRubricText` (Task 1); `useTaskRubrics` hook (`getRubric`).
- Produces: no interface change — `runAiAnalyze`'s internal behavior changes, but it is not exported/consumed by any other file.

**Design note:** `runAiAnalyze` is not exported and reads live antd `Select` state, so
driving it through full form interaction would mean simulating AntD `Select` dropdowns in
jsdom — the same fragility this codebase already avoids elsewhere by testing `buildWorkPayload`
as a standalone pure function instead of through the rendered form. This task follows that
same established pattern: the payload-building logic is extracted into a new pure, exported
function (`buildAiSuggestPayload`), and only that function is unit-tested. `runAiAnalyze`
itself becomes a thin wrapper that calls it — its manual QA is covered by Task 7's browser
verification step.

- [ ] **Step 1: Write the failing test**

Add this new `describe` block to the existing test file `frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx` (after the existing `describe('buildWorkPayload', ...)` block):

```typescript
describe('buildAiSuggestPayload', () => {
  it('sin rubricText cuando valuationType no es rubric', () => {
    const payload = buildAiSuggestPayload('sa-1', 'una descripción', undefined);
    expect(payload).toEqual({ subjectAssignmentId: 'sa-1', description: 'una descripción' });
  });

  it('incluye rubricText cuando se provee', () => {
    const payload = buildAiSuggestPayload('sa-1', 'una descripción', 'Rúbrica Y\nDesc Y\nCrit Y: Desc crit Y');
    expect(payload).toEqual({
      subjectAssignmentId: 'sa-1',
      description: 'una descripción',
      rubricText: 'Rúbrica Y\nDesc Y\nCrit Y: Desc crit Y',
    });
  });
});
```

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/CreateWorkModal.test.tsx`
Expected: FAIL with "buildAiSuggestPayload is not exported" (it doesn't exist yet).

- [ ] **Step 2: Write minimal implementation**

In `frontend/src/components/teacher/CreateWorkModal.tsx`:

Add imports (below the existing `useRubrics` import):
```typescript
import useTaskRubrics from '../../hooks/useTaskRubrics';
import { buildRubricText } from '../../utils/rubricText';
```

Add this pure exported function next to `buildWorkPayload` (same top-level scope, so it's importable and unit-testable the same way):
```typescript
// Pure mapper: builds the POST body for the AI work-tagging suggestion endpoint.
export function buildAiSuggestPayload(
  subjectAssignmentId: string,
  description: string | undefined,
  rubricText: string | undefined,
): Record<string, any> {
  return { subjectAssignmentId, description, ...(rubricText && { rubricText }) };
}
```

Inside the component, add the hook next to `const { rubrics, fetchRubrics } = useRubrics();`:
```typescript
  const { getRubric } = useTaskRubrics();
```

Replace the existing `runAiAnalyze` function with:
```typescript
  const runAiAnalyze = async () => {
    const saId = form.getFieldValue('subjectAssignmentId');
    const description = form.getFieldValue('description');
    const currentValuationType = form.getFieldValue('valuationType');
    const currentRubricId = form.getFieldValue('rubricId');
    if (!saId) { message.warning('Selecciona primero la asignatura'); return; }
    setAiLoading(true);
    try {
      let rubricText: string | undefined;
      if (currentValuationType === 'rubric' && currentRubricId) {
        const rubric = await getRubric(currentRubricId);
        if (rubric) rubricText = buildRubricText(rubric);
      }
      if (!description && !rubricText) {
        message.warning('Escribe la descripción o selecciona una rúbrica');
        return;
      }
      const r = await apiClient.post(
        '/criterion-knowledge/work-tagging/suggest',
        buildAiSuggestPayload(saId, description, rubricText),
      );
      const sugg = r.data.suggestions || [];
      setAiSuggestions(sugg);
      setAiChecked(Object.fromEntries(sugg.map((s: any) => [s.basicKnowledgeId, s.confidence >= 0.4])));
    } catch (e) { console.error('runAiAnalyze failed', e); message.error('No se pudo analizar con IA'); } finally { setAiLoading(false); }
  };
```

- [ ] **Step 3: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/teacher/__tests__/CreateWorkModal.test.tsx`
Expected: PASS (all existing tests + the 2 new `buildAiSuggestPayload` tests)

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/teacher/CreateWorkModal.tsx frontend/src/components/teacher/__tests__/CreateWorkModal.test.tsx
git commit -m "feat(cuaderno): CreateWorkModal lee la rúbrica automáticamente en la sugerencia de IA"
```

---

### Task 7: Deploy frontend + verificación final

**Files:** none (deploy-only task; no backend changes anywhere in this plan, so no `centralized_grades` no-regression diff is needed).

**Interfaces:** N/A.

- [ ] **Step 1: Full test suite**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/utils/__tests__/rubricText.test.ts src/components/teacher/__tests__/SaberTaggingPanel.test.tsx src/components/teacher/__tests__/WorkSaberDrawer.test.tsx src/components/teacher/__tests__/TrabajosTab.test.tsx src/pages/teacher/__tests__/ActivitiesPage.test.tsx src/components/teacher/__tests__/CreateWorkModal.test.tsx`
Expected: all PASS.

- [ ] **Step 2: TypeScript check**

Run: `cd /opt/mw-panel/frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build succeeds, `dist/` produced.

- [ ] **Step 4: Deploy**

```bash
sudo cp -r /opt/mw-panel/frontend/dist/* /opt/mw-panel/frontend-dist/
```

- [ ] **Step 5: Verify**

```bash
curl -s https://plataforma.mundoworld.school/api/health/status
```
Expected: `{"status":"OK", ...}`.

Manually verify in a browser (or note that this cannot be automated in this environment — no browser tool available): open the Cuaderno → Trabajos tab, click "Saberes" on a task row, confirm the panel opens with the manual selector and a "Sugerir con IA" button; repeat on `/teacher/activities` for an activity row; open `CreateWorkModal`, pick "Rúbrica" as valuation type and a rubric, click "Analizar descripción/rúbrica", confirm no console errors.

- [ ] **Step 6: Update ledger**

Append to `/opt/.superpowers/sdd/progress.md`:
```
## SaberesIA — Sugerencia de IA para etiquetado de saberes (2026-07-08)
Task 1-7: complete. Deploy verificado, health OK.
```
