import { useEffect, useState } from 'react';
import { DatePicker, message } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import AcademiaGrid, { Palette } from './academia/AcademiaGrid';
import TrafficLightFace from './academia/TrafficLightFace';
import { subjectTasksService, SubjectTaskLevel } from '../../services/subjectTasksService';

interface Props {
  subjectAssignmentId: string;
  students: { id: string; name: string }[];
}

const PALETTE: Palette = {
  verde: { label: 'Bien', color: '#2E7D52' },
  naranja: { label: 'Regular', color: '#B45309' },
  roja: { label: 'Mal', color: '#C43030' },
};
const ORDER: SubjectTaskLevel[] = ['verde', 'naranja', 'roja'];

export default function SubjectTasksTab({ subjectAssignmentId, students }: Props) {
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [value, setValue] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    subjectTasksService.getDay(subjectAssignmentId, date.format('YYYY-MM-DD')).then((data) => {
      const next: Record<string, string> = {};
      Object.entries(data).forEach(([studentId, v]) => { next[studentId] = v.level; });
      setValue(next);
    });
  }, [subjectAssignmentId, date]);

  const cycle = (current: string | undefined): string => {
    const idx = current ? ORDER.indexOf(current as SubjectTaskLevel) : -1;
    return ORDER[(idx + 1) % ORDER.length];
  };

  // Igual que en el cuaderno de tarde (AcademiaTareasPage): rellena todos en local,
  // el profesor sigue teniendo que pulsar "Guardar" para persistirlo.
  const fillAllGreen = () => setValue(Object.fromEntries(students.map((s) => [s.id, 'verde'])));

  const handleSave = async () => {
    setSaving(true);
    try {
      const records = students
        .filter((s) => !!value[s.id])
        .map((s) => ({ studentId: s.id, level: value[s.id] as SubjectTaskLevel }));
      await subjectTasksService.saveDay(subjectAssignmentId, date.format('YYYY-MM-DD'), records);
      message.success('Guardado');
    } catch (e: any) {
      message.error(e.response?.data?.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  const gridStudents = students.map((s) => ({ enrollmentId: s.id, studentName: s.name }));

  return (
    <div>
      <DatePicker value={date} onChange={(d) => d && setDate(d)} style={{ marginBottom: 12 }} allowClear={false} />
      <AcademiaGrid
        students={gridStudents}
        value={value}
        palette={PALETTE}
        cycle={cycle}
        renderCell={(v) => <TrafficLightFace level={v} size={18} />}
        onChange={(enrollmentId, next) => setValue((prev) => ({ ...prev, [enrollmentId]: next }))}
        onSave={handleSave}
        onFillAll={fillAllGreen}
        fillAllLabel="Todas verdes"
        saving={saving}
      />
    </div>
  );
}
