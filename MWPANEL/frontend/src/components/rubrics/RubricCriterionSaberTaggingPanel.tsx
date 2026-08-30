import React, { useEffect, useRef, useState } from 'react';
import { Select, Space, Spin, Button, message, Checkbox, Tag, Typography, Empty, Tooltip } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';

interface SubjectLite { id: string; name: string; code: string; }
interface SaberLite { id: string; code: string; title: string; description?: string; }
interface AiSuggestion { basicKnowledgeId: string; code?: string; name: string; confidence: number; }

export interface RubricCriterionSaberTaggingPanelProps {
  rubricCriterionId: string;
  defaultSubjectId?: string;
  criterionDescription?: string;
  onSaved?: () => void;
}

const RubricCriterionSaberTaggingPanel: React.FC<RubricCriterionSaberTaggingPanelProps> = ({
  rubricCriterionId, defaultSubjectId, criterionDescription, onSaved,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subjects, setSubjects] = useState<SubjectLite[]>([]);
  const [subjectId, setSubjectId] = useState<string | undefined>(defaultSubjectId);
  const [saberes, setSaberes] = useState<SaberLite[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiRan, setAiRan] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[]>([]);
  const [aiChecked, setAiChecked] = useState<Record<string, boolean>>({});
  const isFirstSubjectEffect = useRef(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiClient.get('/subjects'),
      apiClient.get(`/rubric-criterion-knowledge/${rubricCriterionId}`),
    ])
      .then(([subjectsRes, linkedRes]) => {
        setSubjects(subjectsRes.data || []);
        setSelectedIds((linkedRes.data || []).map((s: SaberLite) => s.id));
      })
      .catch(() => message.error('No se pudieron cargar los datos'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rubricCriterionId]);

  useEffect(() => {
    if (!subjectId) { setSaberes([]); return; }
    apiClient.get(`/rubric-criterion-knowledge/subjects/${subjectId}/basic-knowledge`)
      .then((r) => setSaberes(r.data || []))
      .catch(() => setSaberes([]));

    if (isFirstSubjectEffect.current) {
      isFirstSubjectEffect.current = false;
      return;
    }
    // El usuario cambió de asignatura (no la carga inicial): los saberes/sugerencias
    // de la asignatura anterior no pueden pertenecer a la nueva (un BasicKnowledge es
    // siempre de una única asignatura), así que se descartan para no guardar por error
    // saberes de otra materia.
    setSelectedIds([]);
    setAiSuggestions([]);
    setAiChecked({});
    setAiRan(false);
  }, [subjectId]);

  const runAiAnalyze = async () => {
    if (!subjectId) { message.warning('Selecciona primero la asignatura'); return; }
    if (!criterionDescription) { message.warning('Este criterio no tiene descripción para analizar'); return; }
    setAiLoading(true);
    setAiRan(true);
    try {
      const r = await apiClient.post(`/rubric-criterion-knowledge/${rubricCriterionId}/suggest`, {
        subjectId, description: criterionDescription,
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
    const ids = new Set<string>(selectedIds);
    aiSuggestions.filter((s) => aiChecked[s.basicKnowledgeId]).forEach((s) => ids.add(s.basicKnowledgeId));
    setSelectedIds(Array.from(ids));
    message.success('Saberes precargados desde la IA — revísalos abajo');
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiClient.patch(`/rubric-criterion-knowledge/${rubricCriterionId}`, { basicKnowledgeIds: selectedIds });
      message.success('Saberes guardados');
      onSaved?.();
    } catch {
      message.error('No se pudieron guardar los saberes');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin />;

  return (
    <div>
      <Select
        value={subjectId}
        onChange={setSubjectId}
        placeholder="Selecciona asignatura"
        style={{ width: '100%', marginBottom: 12 }}
        options={subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
      />

      <div style={{ marginBottom: 12, padding: 12, background: '#fafafa', borderRadius: 8 }}>
        <Space style={{ marginBottom: 8 }}>
          <RobotOutlined />
          <Typography.Text strong>Asistente IA de saberes</Typography.Text>
          <Button size="small" loading={aiLoading} disabled={!subjectId} onClick={runAiAnalyze}>Sugerir con IA</Button>
        </Space>
        {aiRan && !aiLoading && aiSuggestions.length === 0 && (
          <Empty description="La IA no encontró saberes relacionados; puedes etiquetar manualmente" image={Empty.PRESENTED_IMAGE_SIMPLE} />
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
              Confirmar y precargar saberes
            </Button>
          </div>
        )}
      </div>

      <Select
        mode="multiple"
        allowClear
        style={{ width: '100%' }}
        placeholder={subjectId ? 'Selecciona los saberes que cubre este criterio' : 'Elige antes una asignatura'}
        disabled={!subjectId}
        optionFilterProp="label"
        value={selectedIds}
        onChange={setSelectedIds}
        options={saberes.map((s) => ({ label: `${s.code} · ${s.title}`, value: s.id }))}
        optionRender={(option: any) => {
          const desc = saberes.find((s) => s.id === option?.value)?.description || '';
          return desc
            ? <Tooltip placement="right" title={desc}><span>{option.label}</span></Tooltip>
            : <span>{option.label}</span>;
        }}
      />
      <Space style={{ marginTop: 8 }}>
        <Button size="small" type="primary" loading={saving} onClick={save}>Guardar saberes</Button>
      </Space>
    </div>
  );
};

export default RubricCriterionSaberTaggingPanel;
