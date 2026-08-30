import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('integridad de la nota cero', () => {
  it('Test Yourself distingue ausencia, cero y valor inválido en rúbricas', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/pages/teacher/TestYourselfPage.tsx'), 'utf8');
    expect(source).not.toContain('const finalGrade = grade.numeric_grade || 0');
    expect(source).toContain('grade.numeric_grade === null || grade.numeric_grade === undefined');
    expect(source).toContain('Sin calificar');
  });

  it('la escala de competencias admite 0-10 y no excluye el cero del radar', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/evaluation/CompetencyForm.tsx'), 'utf8');
    expect(source).toContain('label="Puntuación (0-10)"');
    expect(source).toContain("min: 0, max: 10");
    expect(source).not.toContain('evaluation.score > 0');
  });

  it('las vistas familiares muestran promedios cero cuando existen notas', () => {
    const activities = readFileSync(resolve(process.cwd(), 'src/pages/family/ActivitiesPage.tsx'), 'utf8');
    expect(activities).toContain("stats.averageScore !== null");
    expect(activities).not.toContain("stats.averageScore > 0 ? 'Promedio Puntuación'");

    const tasks = readFileSync(resolve(process.cwd(), 'src/pages/family/TasksPage.tsx'), 'utf8');
    expect(tasks).toContain('stats.graded > 0');
    expect(tasks).not.toContain('stats.averageGrade > 0');
  });

  it('el perfil docente no presenta como reales estadísticas que el endpoint no devuelve', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/pages/teacher/TeacherProfilePage.tsx'), 'utf8');
    expect(source).not.toContain('averageClassGrade');
    expect(source).not.toContain('attendanceRate');
    expect(source).not.toContain('completedActivities');
    expect(source).toContain('stats.weeklyHours');
    expect(source).toContain('stats.totalClasses');
  });

  it('la valoración masiva permite introducir cero', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/pages/teacher/ActivitiesPage.tsx'), 'utf8');
    expect(source).toContain("bulkValue === ''");
    expect(source).not.toContain('!selectedActivity || !bulkValue');
  });

  it('las tarjetas de progreso muestran una puntuación cero', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/assignments/StudentProgressCard.tsx'), 'utf8');
    expect(source).toContain("progress.score ?? '-'");
    expect(source).not.toContain("progress.score || '-'");
  });

  it('la analítica diferencia ausencia de datos y cero real', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/grades/UnifiedGradingManager.tsx'), 'utf8');
    expect(source).toContain("averageGrade ?? 'Sin datos'");
    expect(source).toContain("improvement ?? 'Sin histórico'");
    expect(source).not.toContain("improvement || '+0%'");
  });

  it('el historial de rúbricas no vuelve a dividir la nota interna entre el máximo de la tarea', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/pages/teacher/TestYourselfPage.tsx'), 'utf8');
    expect(source).toContain('const centerGrade = isRubric');
    expect(source).toContain('Math.min(100, Number(record.numericGrade))');
    expect(source).toContain('Array.isArray(record.rubricScores) && record.rubricScores.length > 0');
  });
});
