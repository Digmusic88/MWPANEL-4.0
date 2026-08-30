import { ExamGrade } from './exam-grade.entity';

describe('ExamGrade scale semantics', () => {
  const grade = (value: number, scale: string, maxPoints?: number, metadata?: any) => {
    const entity = new ExamGrade();
    entity.numericGrade = value;
    entity.gradeScale = scale;
    entity.task = maxPoints === undefined ? undefined : ({ maxPoints } as any);
    entity.metadata = metadata;
    return entity;
  };

  it('prioriza el máximo real de la tarea frente a una etiqueta legacy', () => {
    expect(grade(85, '1-10', 100).getGradePercentage()).toBe(85);
  });

  it('respeta una escala sobre diez cuando no existe máximo más fiable', () => {
    expect(grade(8.5, '1-10').getGradePercentage()).toBe(85);
  });

  it('acepta máximos numéricos persistidos como texto', () => {
    expect(grade(43.75, '100.00').getGradePercentage()).toBe(43.75);
  });

  it('usa los metadatos antes que el resto de fuentes', () => {
    expect(grade(35, '1-10', 100, { maxPoints: 70 }).getGradePercentage()).toBe(50);
  });

  it('normaliza las dos representaciones de emoji que usa el sistema', () => {
    const entity = grade(0, '100');
    entity.emojiGrade = 'happy';
    expect(entity.getGradePercentage()).toBe(90);
    entity.emojiGrade = '😐';
    expect(entity.getGradePercentage()).toBe(66);
  });

  it('aplica el aprobado en porcentaje y conserva umbrales legacy sobre diez', () => {
    expect(grade(49, '100').isPassingGrade()).toBe(false);
    expect(grade(50, '100').isPassingGrade()).toBe(true);
    expect(grade(49, '100').isPassingGrade(5)).toBe(false);
  });

  it('mantiene separadas la nota del centro y su proyección LOMLOE', () => {
    const entity = grade(87.5, '100');
    expect(entity.getGradePercentage()).toBe(87.5);
    expect(entity.getLomloeGrade()).toBe(8.75);
    expect(entity.numericGrade).toBe(87.5);
  });

  it('conserva 15/20 y deriva 75/100 y 7.5/10', () => {
    const entity = grade(15, '20', 20);
    expect(entity.numericGrade).toBe(15);
    expect(entity.getOriginalScaleMaximum()).toBe(20);
    expect(entity.getGradePercentage()).toBe(75);
    expect(entity.getLomloeGrade()).toBe(7.5);
  });

  it('una rúbrica conserva el porcentaje interno sobre cien', () => {
    const entity = grade(80, '1-10', 10, { maxPoints: 10 });
    entity.rubricScores = [{ points: 8, weight: 1 }] as any;
    expect(entity.getOriginalScaleMaximum()).toBe(100);
    expect(entity.getGradePercentage()).toBe(80);
  });
});
