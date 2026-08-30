import React, { useEffect, useRef, useState } from 'react';
import { Modal, Select, Button, Spin, message, Typography, Space, Alert, Divider, Tooltip } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';

interface SubjectLite { id: string; name: string; code: string; }
interface SaberLite { id: string; code: string; title: string; description?: string; }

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
  weight?: number;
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
    if (!open) return;
    if (!subjectId) { setSaberes([]); return; }
    // rubricId → el backend filtra el catálogo por el curso/ciclo del grupo del rubric
    // (arregla ESO: el subject canónico tiene los saberes de los 4 cursos; así solo salen los del curso).
    apiClient.get(`/rubric-criterion-knowledge/subjects/${subjectId}/basic-knowledge?rubricId=${rubricId}`)
      .then((r) => setSaberes(r.data || [])).catch(() => setSaberes([]));
    if (isFirstSubjectEffect.current) { isFirstSubjectEffect.current = false; return; }
    // Cambio real de asignatura: los saberes de la anterior no valen; limpiar sugerencias.
    setSections([]); setAiRan(false);
  }, [open, subjectId, rubricId]);

  const runAi = async () => {
    if (!subjectId) { message.warning('Elige una asignatura primero'); return; }
    setAiLoading(true);
    try {
      const r = await apiClient.post(`/rubric-criterion-knowledge/rubrics/${rubricId}/suggest-all`, { subjectId });
      const secs: SectionState[] = (r.data?.criteria || []).map((c: any) => ({
        rubricCriterionId: c.rubricCriterionId,
        name: c.name,
        weight: typeof c.weight === 'number' ? c.weight : undefined,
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
        weights: sections.filter((s) => typeof s.weight === 'number').map((s) => ({ rubricCriterionId: s.rubricCriterionId, weight: s.weight })),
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
  const saberDescById = new Map(saberes.map((s) => [s.id, s.description || '']));
  // Tooltip con la descripción al pasar el ratón (muchos saberes comparten título).
  // Mantiene `label` como string para que el buscador (optionFilterProp="label") siga funcionando.
  const saberOptionRender = (option: any) => {
    const desc = saberDescById.get(option?.value) || '';
    return desc
      ? <Tooltip placement="right" title={desc}><span>{option.label}</span></Tooltip>
      : <span>{option.label}</span>;
  };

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
            {typeof s.weight === 'number' && (
              <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                {Math.round(s.weight * 100)}%
              </Typography.Text>
            )}
            <Select mode="multiple" style={{ width: '100%', marginTop: 4 }} placeholder="Saberes de esta sección"
              value={s.selectedIds} onChange={(ids) => setSectionIds(s.rubricCriterionId, ids)}
              options={saberOptions} showSearch optionFilterProp="label" optionRender={saberOptionRender} />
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
