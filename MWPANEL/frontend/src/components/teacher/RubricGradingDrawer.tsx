import { useEffect, useState } from 'react';
import { Drawer, Button, Space, message, Spin } from 'antd';
import apiClient from '../../services/apiClient';
import useTaskRubrics, { Rubric } from '../../hooks/useTaskRubrics';
import RubricGradingInterface from '../rubrics/RubricGradingInterface';

interface Props {
  open: boolean;
  taskId: string;
  studentId: string;
  rubricId: string;
  onClose: () => void;
  onSaved: (finalGrade: number) => void;
}

export default function RubricGradingDrawer({ open, taskId, studentId, rubricId, onClose, onSaved }: Props) {
  const { getRubric } = useTaskRubrics();
  const [rubric, setRubric] = useState<Rubric | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedCells, setSelectedCells] = useState<Record<string, string>>({});
  const [finalGrade, setFinalGrade] = useState(0);
  const [percentage, setPercentage] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setSelectedCells({});
    setFinalGrade(0);
    setPercentage(0);
    (async () => {
      const rubricData = await getRubric(rubricId);
      if (cancelled || !rubricData) { setLoading(false); return; }
      setRubric(rubricData);

      // Carga la calificación existente (si la hay) para este alumno, igual que
      // TestYourselfPage.tsx: GET .../tasks/:taskId devuelve students[] con su
      // grade ya embebido por el backend (student.grade.rubricScores).
      try {
        const res = await apiClient.get(`/tasks/exam-grades/tasks/${taskId}`);
        const student = (res.data?.students || []).find((s: any) => s.id === studentId);
        const existingGrade = student?.grade;
        if (existingGrade?.rubricScores && existingGrade.rubricScores.length > 0) {
          const cellsMap: Record<string, string> = {};
          existingGrade.rubricScores.forEach((score: any) => {
            const criterion = rubricData.criteria.find((c) => c.id === (score.criterion_id ?? score.criterionId));
            if (!criterion) return;
            const levelId = score.level_id ?? score.levelId;
            const points = score.points ?? score.selectedLevelId;
            // scoreValue es 'decimal' en Postgres → TypeORM lo devuelve como string
            // (ej. "10.00"), así que compararlo con el `points` numérico siempre
            // fallaba. level_id ya identifica el nivel exacto usado al calificar,
            // sin necesidad de derivarlo por valor.
            const level = levelId
              ? rubricData.levels.find((l) => l.id === levelId)
              : rubricData.levels.find((l) => Number(l.scoreValue) === Number(points));
            if (level) cellsMap[criterion.id] = level.id;
          });
          setSelectedCells(cellsMap);
          setFinalGrade(existingGrade.numericGrade || 0);
          setPercentage(existingGrade.numericGrade || 0);
        }
      } catch {
        // Sin calificación previa — formulario en blanco, comportamiento esperado.
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, taskId, studentId, rubricId]);

  const handleSave = async () => {
    if (!rubric) return;
    const missing = rubric.criteria.filter((c) => !selectedCells[c.id]);
    if (missing.length > 0) {
      message.error(`Faltan criterios por evaluar: ${missing.map((c) => c.name).join(', ')}`);
      return;
    }
    setSaving(true);
    try {
      const selectedCellsArray = Object.entries(selectedCells).map(([criterionId, levelId]) => ({ criterionId, levelId }));
      await apiClient.post(`/tasks/exam-grades/tasks/${taskId}/students/${studentId}/grade-with-rubric`, {
        taskId,
        studentId,
        selectedCells: selectedCellsArray,
        gradedAt: new Date().toISOString(),
        finalGrade,
        percentage,
      });
      message.success('Calificación con rúbrica guardada');
      onSaved(finalGrade);
      onClose();
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar la calificación');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title="Calificar con rúbrica"
      open={open}
      onClose={onClose}
      width={typeof window !== 'undefined' ? Math.min(window.innerWidth - 32, 1600) : 1200}
      destroyOnClose
      footer={
        <Space style={{ float: 'right' }}>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="primary" loading={saving} onClick={handleSave}>Guardar</Button>
        </Space>
      }
    >
      {loading || !rubric ? (
        <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>
      ) : (
        <RubricGradingInterface
          rubric={rubric}
          selectedCells={selectedCells}
          onCellSelect={(criterionId, levelId) => setSelectedCells((prev) => ({ ...prev, [criterionId]: levelId }))}
          onGradeCalculated={(grade, pct) => { setFinalGrade(grade); setPercentage(pct); }}
        />
      )}
    </Drawer>
  );
}
