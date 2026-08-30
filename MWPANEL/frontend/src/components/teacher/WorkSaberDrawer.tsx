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
  const [workMetaError, setWorkMetaError] = useState(false);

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
    setWorkMetaError(false);
    try {
      const workRes = await apiClient.get(workEndpoint());
      setWorkMeta({
        description: workRes.data?.description,
        valuationType: workRes.data?.valuationType,
        rubricId: workRes.data?.rubricId,
      });
    } catch {
      setWorkMeta(null);
      setWorkMetaError(true);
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
                {taggingMetaLoading ? <Spin /> : workMetaError ? (
                  <Empty description="No se pudo cargar el trabajo">
                    <Button size="small" onClick={openTagging}>Reintentar</Button>
                  </Empty>
                ) : (work && workMeta) && (
                  <SaberTaggingPanel
                    key={work.id}
                    workId={work.id}
                    workSource={work.source as 'task' | 'activity'}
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
