import React, { useEffect, useState } from 'react';
import { Modal, Form, InputNumber, Button, Alert, Spin, Typography, Space, Tag, Tooltip, Divider, message } from 'antd';
import apiClient from '../../services/apiClient';
import { gradebookStructureService, TabNode } from '../../services/gradebookStructureService';

const { Text } = Typography;

interface WeightComponent { weight: number; enabled?: boolean; minimumItems?: number; scale?: string }
type WeightConfiguration = Record<string, WeightComponent>;

interface ColumnLite {
  id: string;
  source: 'activity' | 'task' | 'test';
  name: string;
  weight?: number | null;
  categoryId?: string;
}

interface GradebookWeightsModalProps {
  open: boolean;
  subjectId?: string;
  subjectAssignmentId?: string;
  columns?: ColumnLite[];
  tabs?: TabNode[];
  onChanged?: () => void;
  onClose: () => void;
  onSaved?: () => void;
}

const READONLY_LABELS: Record<string, string> = {
  evaluations: 'Evaluación competencial',
  rubrics: 'Rúbricas',
  ai_assessments: 'IA',
  projects: 'Proyectos',
  participation: 'Participación',
  homework: 'Deberes',
  presentations: 'Presentaciones',
  tasks: 'Tareas (antiguo)',
  exams: 'Test Yourself (antiguo)',
  activities: 'Actividades (antiguo)',
};

const GradebookWeightsModal: React.FC<GradebookWeightsModalProps> = ({ open, subjectId, subjectAssignmentId, columns, tabs, onChanged, onClose, onSaved }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configId, setConfigId] = useState<string | null>(null);
  const [weightConfig, setWeightConfig] = useState<WeightConfiguration | null>(null);
  const [criteriaWeight, setCriteriaWeight] = useState(0);

  useEffect(() => {
    if (open && subjectId) loadConfig(subjectId);
  }, [open, subjectId]);

  const loadConfig = async (sid: string) => {
    setLoading(true);
    try {
      const res = await apiClient.get(`/grade-configurations?subjectId=${sid}`);
      const list = res.data || [];
      const cfg = Array.isArray(list) && list.length > 0 ? list[0] : null;
      if (!cfg) {
        setConfigId(null);
        setWeightConfig(null);
        setCriteriaWeight(0);
        return;
      }
      const wc: WeightConfiguration = cfg.weightConfiguration || {};
      setConfigId(cfg.id);
      setWeightConfig(wc);
      setCriteriaWeight(Number(wc.criteria?.weight ?? 0));
    } catch {
      setConfigId(null);
      setWeightConfig(null);
      setCriteriaWeight(0);
      message.error('No se pudieron cargar los pesos de la asignatura');
    } finally {
      setLoading(false);
    }
  };

  const cuadernoWeight = Math.max(0, 100 - criteriaWeight);

  const handleSave = async () => {
    if (!configId || !weightConfig) return;
    setSaving(true);
    try {
      const updated: WeightConfiguration = {
        ...weightConfig,
        criteria: { ...(weightConfig.criteria || { minimumItems: 1, scale: 'numeric_0_100' }), weight: criteriaWeight, enabled: criteriaWeight > 0 },
        cuaderno: { ...(weightConfig.cuaderno || { minimumItems: 1, scale: 'numeric_0_100' }), weight: cuadernoWeight, enabled: true },
      };
      await apiClient.put(`/grade-configurations/${configId}`, { weightConfiguration: updated });
      message.success('Pesos guardados. Pulsa Recalcular para aplicar los nuevos pesos.');
      onSaved?.();
      onClose();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudieron guardar los pesos');
    } finally {
      setSaving(false);
    }
  };

  const readonlyEntries = weightConfig
    ? Object.entries(weightConfig).filter(([k]) => k !== 'criteria' && k !== 'cuaderno')
    : [];

  const cols = columns || [];
  const allTabs = tabs || [];

  // Persiste el peso de UNA columna (activity → /activities, task/test → /tasks).
  const patchColumnWeight = async (col: ColumnLite, weight: number | null) => {
    try {
      const endpoint = col.source === 'activity' ? `/activities/${col.id}` : `/tasks/${col.id}`;
      await apiClient.patch(endpoint, { weight });
      message.success(weight === null ? 'Peso vaciado (reparto equitativo)' : `Peso de "${col.name}" actualizado`);
      onChanged?.();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudo guardar el peso de la columna');
    }
  };

  const patchCategoryWeight = async (categoryId: string, weight: number | null) => {
    try {
      await gradebookStructureService.updateCategory(categoryId, { weight });
      message.success('Peso de la categoría actualizado');
      onChanged?.();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudo guardar el peso de la categoría');
    }
  };

  const patchTabWeight = async (tabId: string, weight: number | null) => {
    try {
      await gradebookStructureService.updateTab(tabId, { weight });
      message.success('Peso de la pestaña actualizado');
      onChanged?.();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudo guardar el peso de la pestaña');
    }
  };

  // % efectivo dentro de un mismo grupo de hermanos. Vacío cuenta como 1 solo si algún hermano tiene peso.
  const effectivePercent = (weight: number | null | undefined, siblingWeights: Array<number | null | undefined>): number | null => {
    const anyWeighted = siblingWeights.some((w) => w !== null && w !== undefined);
    if (!anyWeighted) return null;
    const w = (x: number | null | undefined) => (x === null || x === undefined ? 1 : x);
    const total = siblingWeights.reduce((s, x) => s + w(x), 0);
    if (total <= 0) return null;
    return Math.round((w(weight) / total) * 100);
  };

  const evaluationTabs = allTabs.filter((t) => t.type === 'evaluation');

  return (
    <Modal
      title="Pesos de la nota ponderada"
      open={open}
      onCancel={onClose}
      footer={
        weightConfig
          ? [
              <Button key="cancel" onClick={onClose}>Cancelar</Button>,
              <Button key="save" type="primary" loading={saving} onClick={handleSave}>Guardar</Button>,
            ]
          : [<Button key="close" onClick={onClose}>Cerrar</Button>]
      }
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
      ) : !weightConfig ? (
        <Alert
          type="info"
          showIcon
          message="Aún no hay configuración de pesos"
          description="Aún no hay configuración de pesos; pulsa Recalcular para crearla con los pesos por defecto (Cuaderno 100%) y luego edítalos."
        />
      ) : (
        <>
          <Text type="secondary">
            Criterios (LOMLOE) es un % aparte de tu Cuaderno. El resto (Cuaderno) se calcula con el peso que
            des a cada pestaña y columna más abajo. El peso de Criterios solo se aplica cuando el modo LOMLOE
            del trimestre es 'derivar'.
          </Text>
          <Form layout="horizontal" labelCol={{ span: 10 }} wrapperCol={{ span: 10 }} style={{ marginTop: 16 }}>
            <Form.Item label="Criterios (LOMLOE)">
              <InputNumber
                aria-label="Criterios (LOMLOE)"
                min={0}
                max={100}
                value={criteriaWeight}
                onChange={(v) => setCriteriaWeight(Number(v) || 0)}
                addonAfter="%"
                style={{ width: 120 }}
              />
            </Form.Item>
          </Form>
          <Space style={{ marginBottom: 8 }}>
            <Tag color="blue" style={{ fontSize: 13, padding: '2px 10px' }}>Cuaderno: {cuadernoWeight}%</Tag>
          </Space>
          {readonlyEntries.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Text type="secondary">Otros componentes (solo lectura):</Text>
              <div style={{ marginTop: 6 }}>
                {readonlyEntries.map(([k, v]) => (
                  <Tag key={k} style={{ marginBottom: 4 }}>{(READONLY_LABELS[k] || k)}: {Number(v?.weight ?? 0)}%</Tag>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {evaluationTabs.length > 0 && (
        <>
          <Divider style={{ margin: '16px 0' }} />
          <Text strong>Peso de tu Cuaderno (pestañas → categorías → columnas)</Text>
          <div style={{ marginTop: 4, marginBottom: 12 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Vacío = reparto equitativo entre hermanos. 0 = no cuenta. Se recalcula automáticamente al editar.
            </Text>
          </div>
          {evaluationTabs.map((tab) => {
            const tabWeights = evaluationTabs.map((t) => (t.weight !== null ? Number(t.weight) : null));
            const tabEff = evaluationTabs.length > 1 ? effectivePercent(tab.weight !== null ? Number(tab.weight) : null, tabWeights) : null;
            return (
              <div key={tab.id} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Text strong>{tab.name}</Text>
                  {evaluationTabs.length > 1 && (
                    <>
                      <Tooltip title="Peso de esta pestaña dentro del Cuaderno. Vacío = reparto equitativo. 0 = no cuenta.">
                        <InputNumber
                          aria-label={`Peso de la pestaña ${tab.name}`}
                          size="small"
                          min={0}
                          step={0.5}
                          style={{ width: 130 }}
                          addonAfter="peso"
                          defaultValue={tab.weight !== null ? Number(tab.weight) : undefined}
                          onBlur={(e) => {
                            const raw = (e.target as HTMLInputElement).value;
                            const cur = tab.weight !== null ? Number(tab.weight) : null;
                            if (raw === '') { if (cur !== null) patchTabWeight(tab.id, null); return; }
                            const v = parseFloat(raw.replace(',', '.'));
                            if (!isNaN(v) && v !== cur) patchTabWeight(tab.id, v);
                          }}
                          onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
                        />
                      </Tooltip>
                      {tabEff !== null && <Tag color="blue" style={{ margin: 0 }}>{tabEff}%</Tag>}
                    </>
                  )}
                </div>
                {tab.categories.map((category) => {
                  const catWeights = tab.categories.map((c) => (c.weight !== null ? Number(c.weight) : null));
                  const catEff = tab.categories.length > 1 ? effectivePercent(category.weight !== null ? Number(category.weight) : null, catWeights) : null;
                  const catCols = cols.filter((c) => c.categoryId === category.id);
                  return (
                    <div key={category.id} style={{ marginLeft: 16, marginTop: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Text>{category.name}</Text>
                        {tab.categories.length > 1 && (
                          <>
                            <Tooltip title="Peso de esta categoría dentro de su pestaña. Vacío = reparto equitativo. 0 = no cuenta.">
                              <InputNumber
                                aria-label={`Peso de la categoría ${category.name}`}
                                size="small"
                                min={0}
                                step={0.5}
                                style={{ width: 130 }}
                                addonAfter="peso"
                                defaultValue={category.weight !== null ? Number(category.weight) : undefined}
                                onBlur={(e) => {
                                  const raw = (e.target as HTMLInputElement).value;
                                  const cur = category.weight !== null ? Number(category.weight) : null;
                                  if (raw === '') { if (cur !== null) patchCategoryWeight(category.id, null); return; }
                                  const v = parseFloat(raw.replace(',', '.'));
                                  if (!isNaN(v) && v !== cur) patchCategoryWeight(category.id, v);
                                }}
                                onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
                              />
                            </Tooltip>
                            {catEff !== null && <Tag color="blue" style={{ margin: 0 }}>{catEff}%</Tag>}
                          </>
                        )}
                      </div>
                      {catCols.map((col) => {
                        const colWeights = catCols.map((c) => c.weight);
                        const colEff = catCols.length > 1 ? effectivePercent(col.weight, colWeights) : null;
                        return (
                          <div key={col.id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, marginLeft: 16 }}>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{col.name}</span>
                            <Tooltip title="Peso de esta columna dentro de su categoría. Vacío = reparto equitativo. 0 = no cuenta.">
                              <InputNumber
                                aria-label={`Peso de ${col.name}`}
                                size="small"
                                min={0}
                                step={0.5}
                                style={{ width: 130 }}
                                addonAfter="peso"
                                defaultValue={col.weight ?? undefined}
                                onBlur={(e) => {
                                  const raw = (e.target as HTMLInputElement).value;
                                  const cur = col.weight ?? null;
                                  if (raw === '') { if (cur !== null) patchColumnWeight(col, null); return; }
                                  const v = parseFloat(raw.replace(',', '.'));
                                  if (!isNaN(v) && v !== cur) patchColumnWeight(col, v);
                                }}
                                onPressEnter={(e) => (e.target as HTMLInputElement).blur()}
                              />
                            </Tooltip>
                            <span style={{ width: 48, textAlign: 'right' }}>
                              {colEff !== null ? <Tag color="blue" style={{ margin: 0 }}>{colEff}%</Tag> : <Text type="secondary" style={{ fontSize: 11 }}>—</Text>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </>
      )}
    </Modal>
  );
};

export default GradebookWeightsModal;
