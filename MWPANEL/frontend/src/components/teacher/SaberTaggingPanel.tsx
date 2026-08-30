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
