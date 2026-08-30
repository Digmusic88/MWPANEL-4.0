import { GradesService } from '../grades.service';

// buildTestColumns replica el bloque "// 3) Test Yourself" de getGradebook()
// como función pura para poder testearla sin construir todo el servicio.
// Se extrae temporalmente el bloque a un método privado testeable —
// ver Step 2: se añade GradesService.buildTestColumnsFromExamGrades.
describe('GradesService — columnas Test Yourself editables', () => {
  const examGrade = (taskId: string, studentId: string, opts: Partial<{
    rubricId: string | null; numericGrade: number | null; maxPoints: number; visibleToFamilies: boolean; isTestYourself: boolean;
  }> = {}) => ({
    studentId,
    numericGrade: opts.numericGrade ?? 80,
    weight: null,
    gradedAt: new Date('2026-01-01'),
    task: {
      id: taskId,
      title: 'Examen 1',
      maxPoints: opts.maxPoints ?? 100,
      weight: null,
      categoryId: 'cat-1',
      sortOrder: 0,
      isActive: true,
      isTestYourself: opts.isTestYourself ?? true,
      visibleToFamilies: opts.visibleToFamilies ?? true,
      rubricId: opts.rubricId ?? null,
    },
  });

  it('columna sin rubricId: editable=true, rubricId=null', () => {
    const cols = (GradesService as any).buildTestColumnsFromExamGrades([
      examGrade('t1', 's1'),
    ]);
    expect(cols[0].editable).toBe(true);
    expect(cols[0].rubricId).toBeNull();
  });

  it('columna con rubricId: editable=true, rubricId presente', () => {
    const cols = (GradesService as any).buildTestColumnsFromExamGrades([
      examGrade('t1', 's1', { rubricId: 'rub-1' }),
    ]);
    expect(cols[0].editable).toBe(true);
    expect(cols[0].rubricId).toBe('rub-1');
  });

  it('conserva en el cuaderno la escala establecida por el profesor', () => {
    const cols = (GradesService as any).buildTestColumnsFromExamGrades([
      examGrade('t1', 's1', { numericGrade: 75, maxPoints: 20 }),
    ]);
    expect(cols[0].maxScore).toBe(20);
    expect(cols[0].grades.s1).toBe(75);
  });

  it('una rúbrica usa la nota interna sobre cien aunque la tarea conserve otro máximo', () => {
    const row: any = examGrade('t1', 's1', { rubricId: 'rub-1', numericGrade: 80, maxPoints: 10 });
    row.rubricScores = [{ points: 8, weight: 1 }];
    row.getOriginalScaleMaximum = () => 100;
    const cols = (GradesService as any).buildTestColumnsFromExamGrades([row]);
    expect(cols[0].maxScore).toBe(100);
    expect(cols[0].grades.s1).toBe(80);
  });
});
