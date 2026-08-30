import { CentralizedGradesController } from './controllers/centralized-grades.controller';
import { CentralizedGrade } from './entities/centralized-grade.entity';

function makeController(): CentralizedGradesController {
  return Object.create(CentralizedGradesController.prototype) as CentralizedGradesController;
}

describe('CentralizedGradesController — escala 0-100 (SP-D2a)', () => {
  it('usa finalGrade tal cual (0-100), sin multiplicar por 10', () => {
    const c = makeController();
    const grade: any = {
      studentId: 'stu-1',
      finalGrade: 75,
      breakdown: [],
      updatedAt: new Date('2026-06-27T00:00:00Z'),
      student: { user: { profile: { firstName: 'Ana', lastName: 'Pi' } }, enrollmentNumber: 'E1' },
    };
    const row = (c as any).mapGradeToClassRow(grade);
    expect(row.finalGrade).toBe(75);        // NO 750
    expect(row.lomloeGrade).toBe(7.5);      // proyección separada 0-10
    expect(row.isPassing).toBe(true);        // 75 >= 50
    expect(row.hasData).toBe(true);
  });

  it('conserva finalGrade 0 como calificación válida y la proyecta a LOMLOE', () => {
    const c = makeController();
    const grade: any = { studentId: 'stu-2', finalGrade: 0, breakdown: [], updatedAt: new Date(), student: {} };
    const row = (c as any).mapGradeToClassRow(grade);
    expect(row.finalGrade).toBe(0);
    expect(row.lomloeGrade).toBe(0);
    expect(row.achievementLevel).toBe('Insuficiente');
    expect(row.hasData).toBe(true);
    expect(row.isPassing).toBe(false);
  });

  it('un 40 (suspenso en %) se mapea a 40 y isPassing=false', () => {
    const c = makeController();
    const grade: any = { studentId: 'stu-3', finalGrade: 40, breakdown: [], updatedAt: new Date(), student: {} };
    const row = (c as any).mapGradeToClassRow(grade);
    expect(row.finalGrade).toBe(40);
    expect(row.isPassing).toBe(false);
  });

  it('deriva la etiqueta oficial desde la proyección LOMLOE separada', () => {
    const c = makeController();
    const cases = [
      [50, 'Suficiente'],
      [60, 'Bien'],
      [70, 'Notable'],
      [90, 'Sobresaliente'],
    ];

    for (const [finalGrade, expected] of cases) {
      const row = (c as any).mapGradeToClassRow({
        studentId: 'stu', finalGrade, breakdown: [], updatedAt: new Date(), student: {},
      });
      expect(row.achievementLevel).toBe(expected);
    }
  });

  it('las estadísticas conservan el cero y excluyen notas ausentes', () => {
    const c = makeController();
    const statistics = (c as any).calculateClassStatistics([
      { finalGrade: 0 },
      { finalGrade: 100 },
      { finalGrade: null },
    ]);

    expect(statistics.classAverage).toBe(50);
    expect(statistics.passingRate).toBe(50);
    expect(statistics.needsAttentionCount).toBe(1);
    expect(statistics.totalStudents).toBe(3);
    expect(statistics.gradedStudents).toBe(2);
  });

  it('una clase sin notas devuelve ausencia, no una media inventada de cero', () => {
    const c = makeController();
    const statistics = (c as any).calculateClassStatistics([{ finalGrade: null }]);
    expect(statistics.classAverage).toBeNull();
    expect(statistics.passingRate).toBeNull();
    expect(statistics.gradedStudents).toBe(0);
  });
});

describe('CentralizedGradesController — propiedad de calificaciones', () => {
  it('impide que un profesor publique notas pertenecientes a otro profesor', async () => {
    const service = {
      verifyTeacherOwnsGrades: jest.fn().mockResolvedValue(false),
      publishGrades: jest.fn(),
    };
    const controller = new CentralizedGradesController(service as any);

    await expect(controller.publishGrades(
      { gradeIds: ['grade-other'] } as any,
      { user: { role: 'teacher', teacherId: 'teacher-1', id: 'user-1' } },
    )).rejects.toThrow('No tienes acceso');
    expect(service.publishGrades).not.toHaveBeenCalled();
  });

  it('valida también los cambios de estado individuales', async () => {
    const service = {
      verifyTeacherOwnsGrades: jest.fn().mockResolvedValue(false),
      updateGradeStatus: jest.fn(),
    };
    const controller = new CentralizedGradesController(service as any);

    await expect(controller.updateGradeStatus(
      'grade-other',
      { status: 'final' as any },
      { user: { role: 'teacher', teacherId: 'teacher-1', id: 'user-1' } },
    )).rejects.toThrow('No tienes acceso');
    expect(service.updateGradeStatus).not.toHaveBeenCalled();
  });

  it('impide eliminar configuraciones de ponderación ajenas', async () => {
    const service = {
      verifyTeacherOwnsConfiguration: jest.fn().mockResolvedValue(false),
      deleteGradeConfiguration: jest.fn(),
    };
    const controller = new CentralizedGradesController(service as any);

    await expect(controller.deleteGradeConfiguration(
      'config-other',
      { user: { role: 'teacher', teacherId: 'teacher-1', id: 'user-1' } },
    )).rejects.toThrow('No tienes acceso');
    expect(service.deleteGradeConfiguration).not.toHaveBeenCalled();
  });
});

describe('CentralizedGrade — variación desde cero', () => {
  it('trata previousGrade=0 como una nota real', () => {
    const grade = Object.assign(new CentralizedGrade(), { finalGrade: 25, previousGrade: 0 });
    expect(grade.getGradeVariation()).toBe(25);
  });
});
