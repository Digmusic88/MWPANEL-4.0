/**
 * @archivo: RubricPdfImportModal.tsx
 * @módulo: Rubrics (Crear rúbrica desde PDF con IA)
 * @función: Modal para subir un PDF de examen, generar una rúbrica vía IA
 *           (endpoint POST /rubrics/generate-from-pdf) y crearla tras revisión
 *           editable en RubricGrid.
 * @relacionado_con: RubricImporter.tsx (patrón de referencia), RubricGrid.tsx,
 *                    useRubrics.ts
 */

import React, { useEffect, useState } from 'react';
import { Modal, Upload, Button, Input, Select, Spin, message, Space, Typography } from 'antd';
import { InboxOutlined, FilePdfOutlined } from '@ant-design/icons';
import apiClient from '../../services/apiClient';
import { useRubrics, Rubric, RubricCriterion, RubricLevel, RubricCell } from '../../hooks/useRubrics';
import RubricGrid from './RubricGrid';

const { Dragger } = Upload;
const { Text } = Typography;

interface RubricPdfImportModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (rubric: any) => void;
  subjectAssignments?: Array<{ id: string; subject: { id: string; name: string; code: string } }>;
  isAdmin?: boolean;
  ownerTeachers?: Array<{ id: string; name: string }>;
}

// Shape devuelta por POST /rubrics/generate-from-pdf: criterios/niveles SIN id
// y cells FLAT row-major ({content} en orden criterio×nivel, sin criterionId/
// levelId). RubricGrid, en cambio, busca el contenido de cada celda por
// `criterionId`/`levelId` (ver RubricGrid.tsx `getCellContent`), así que aquí
// se enriquece la preview con ids temporales consistentes ANTES de pasarla al
// grid; si no se hiciera esto la rejilla se vería vacía (mismo hueco que ya
// existe hoy en la preview de RubricImporter, que tampoco asigna ids reales).
interface PdfRubricPreview {
  name: string;
  criteria: Array<{ name: string; description?: string; order: number; weight: number }>;
  levels: Array<{ name: string; description?: string; order: number; scoreValue: number; color: string }>;
  cells: Array<{ content: string }>;
  criteriaCount: number;
  levelsCount: number;
  maxScore: number;
  isTemplate: boolean;
  isActive: boolean;
  isVisibleToFamilies: boolean;
  status: string;
}

const buildGridRubric = (data: PdfRubricPreview): Rubric => {
  const criteria: RubricCriterion[] = (data.criteria || []).map((c, i) => ({
    id: `pdf-criterion-${i}`,
    name: c.name,
    description: c.description || '',
    order: c.order ?? i,
    weight: c.weight,
    isActive: true,
  }));
  const levels: RubricLevel[] = (data.levels || []).map((l, j) => ({
    id: `pdf-level-${j}`,
    name: l.name,
    description: l.description || '',
    order: l.order ?? j,
    scoreValue: l.scoreValue,
    color: l.color,
    isActive: true,
  }));
  const cells: RubricCell[] = [];
  for (let i = 0; i < criteria.length; i++) {
    for (let j = 0; j < levels.length; j++) {
      const flat = (data.cells || [])[i * levels.length + j];
      cells.push({
        id: `pdf-cell-${i}-${j}`,
        content: flat?.content || '',
        criterionId: criteria[i].id,
        levelId: levels[j].id,
      });
    }
  }
  return {
    id: 'pdf-preview',
    name: data.name,
    description: '',
    status: (data.status as Rubric['status']) || 'draft',
    isTemplate: !!data.isTemplate,
    isActive: data.isActive !== false,
    isVisibleToFamilies: !!data.isVisibleToFamilies,
    criteriaCount: criteria.length,
    levelsCount: levels.length,
    maxScore: data.maxScore || 100,
    teacherId: '',
    criteria,
    levels,
    cells,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
};

const RubricPdfImportModal: React.FC<RubricPdfImportModalProps> = ({
  visible,
  onClose,
  onSuccess,
  subjectAssignments = [],
  isAdmin = false,
  ownerTeachers = [],
}) => {
  const { createRubric } = useRubrics();
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<Rubric | null>(null);
  const [name, setName] = useState('');
  const [teacherId, setTeacherId] = useState<string | undefined>();
  const [subjectAssignmentId, setSubjectAssignmentId] = useState<string | undefined>();
  const [ownerAssignments, setOwnerAssignments] = useState(subjectAssignments);

  useEffect(() => {
    if (!isAdmin) {
      setOwnerAssignments(subjectAssignments);
    }
  }, [isAdmin, subjectAssignments]);

  useEffect(() => {
    if (visible && isAdmin) {
      setTeacherId(undefined);
      setSubjectAssignmentId(undefined);
      setOwnerAssignments([]);
    }
  }, [visible, isAdmin]);

  const handleOwnerChange = async (ownerTeacherId: string) => {
    setTeacherId(ownerTeacherId);
    setSubjectAssignmentId(undefined);
    setOwnerAssignments([]);
    try {
      const response = await apiClient.get(`/subjects/assignments/teacher/${ownerTeacherId}`);
      setOwnerAssignments(Array.isArray(response.data) ? response.data : []);
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'No se pudieron cargar las asignaturas del profesor');
    }
  };

  const reset = () => {
    setPreview(null);
    setName('');
    setTeacherId(undefined);
    setSubjectAssignmentId(undefined);
    setOwnerAssignments(isAdmin ? [] : subjectAssignments);
    setLoading(false);
    setCreating(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleUpload = async (file: File) => {
    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiClient.post('/rubrics/generate-from-pdf', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      const gridRubric = buildGridRubric(res.data);
      setPreview(gridRubric);
      setName(gridRubric.name || file.name.replace(/\.pdf$/i, ''));
      message.success('Rúbrica generada. Revísala y ajústala antes de crear.');
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'No se pudo generar la rúbrica desde el PDF');
    } finally {
      setLoading(false);
    }
    return false; // evita subida automática de antd, la gestionamos manualmente
  };

  const handleCreate = async () => {
    if (!preview) return;
    if (!name.trim()) {
      message.warning('Pon un nombre a la rúbrica');
      return;
    }
    if (isAdmin && !teacherId) {
      message.warning('Selecciona el profesor propietario');
      return;
    }
    setCreating(true);
    try {
      const rubric = await createRubric({
        name: name.trim(),
        teacherId,
        subjectAssignmentId,
        criteria: preview.criteria.map(({ id, isActive, ...rest }) => rest),
        levels: preview.levels.map(({ id, isActive, ...rest }) => rest),
        cells: preview.cells.map(({ id, criterion, level, ...rest }) => rest),
        // importSource existe en CreateRubricDto del backend (whitelisted),
        // pero no está declarado en el tipo CreateRubricData del frontend →
        // cast puntual necesario solo por este campo extra.
        importSource: 'pdf_ai',
      } as any);
      if (rubric) {
        onSuccess(rubric);
        handleClose();
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      open={visible}
      onCancel={handleClose}
      width={Math.min(window.innerWidth - 32, 1200)}
      title={
        <Space>
          <FilePdfOutlined /> Crear rúbrica desde PDF
        </Space>
      }
      footer={
        preview
          ? [
              <Button key="cancel" onClick={handleClose}>
                Cancelar
              </Button>,
              <Button key="create" type="primary" loading={creating} onClick={handleCreate}>
                Crear rúbrica
              </Button>,
            ]
          : [
              <Button key="cancel" onClick={handleClose}>
                Cancelar
              </Button>,
            ]
      }
    >
      {!preview ? (
        <Spin spinning={loading} tip="La IA está leyendo el PDF y generando la rúbrica...">
          <Dragger
            accept=".pdf"
            multiple={false}
            showUploadList={false}
            beforeUpload={(f) => {
              handleUpload(f as File);
              return false;
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">Arrastra aquí el PDF de la prueba o haz clic para subirlo</p>
            <p className="ant-upload-hint">
              La IA generará una rúbrica con un criterio por pregunta y 4 niveles. PDF con texto (no escaneado).
            </p>
          </Dragger>
        </Spin>
      ) : (
        <div>
          <Space wrap style={{ marginBottom: 12 }}>
            <Input
              style={{ width: 320 }}
              placeholder="Nombre de la rúbrica"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {isAdmin && (
              <Select
                style={{ width: 280 }}
                placeholder="Profesor propietario"
                value={teacherId}
                onChange={handleOwnerChange}
                options={ownerTeachers.map((teacher) => ({
                  value: teacher.id,
                  label: teacher.name,
                }))}
                showSearch
                optionFilterProp="label"
              />
            )}
            <Select
              style={{ width: 280 }}
              placeholder="Asignatura (opcional)"
              allowClear
              value={subjectAssignmentId}
              onChange={setSubjectAssignmentId}
              options={ownerAssignments.map((a) => ({
                value: a.id,
                label: `${a.subject?.name} (${a.subject?.code})`,
              }))}
              showSearch
              optionFilterProp="label"
            />
            <Button onClick={() => setPreview(null)}>Cambiar PDF</Button>
          </Space>
          <Text type="secondary">Revisa y edita los descriptores antes de crear.</Text>
          <div style={{ marginTop: 12, overflowX: 'auto' }}>
            <RubricGrid rubric={preview} editable viewMode="edit" onRubricChange={(r) => setPreview(r)} />
          </div>
        </div>
      )}
    </Modal>
  );
};

export default RubricPdfImportModal;
