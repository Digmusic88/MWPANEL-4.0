import * as ExcelJS from 'exceljs';
import { GradeReportsService } from './grade-reports.service';

describe('GradeReportsService Excel export', () => {
  it('genera un libro restaurable con resumen y calificaciones reales', async () => {
    const service = new GradeReportsService();
    const buffer = await service.generateExcelReport({
      student: {
        id: 'student-1',
        fullName: 'Alumno de prueba',
        enrollmentNumber: 'M-1',
        level: 'Primaria',
        course: '6º',
        classGroups: ['6º A'],
      },
      period: 'Final',
      generatedAt: new Date('2026-06-30T00:00:00Z'),
      summary: { totalSubjects: 1, averageGrade: 75, passingSubjects: 1, excellentGrades: 0 },
      grades: [{
        subject: 'Lengua',
        finalGrade: 75,
        achievementLevel: 'Adecuado',
        isPassing: true,
        trend: 'stable',
        lastUpdate: new Date('2026-06-30T00:00:00Z'),
      }],
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    expect(workbook.getWorksheet('Resumen')).toBeDefined();
    expect(workbook.getWorksheet('Calificaciones')?.getCell('B2').value).toBe(75);
  });
});
