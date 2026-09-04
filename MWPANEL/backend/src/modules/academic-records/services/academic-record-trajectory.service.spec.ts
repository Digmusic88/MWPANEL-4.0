import { DataSource } from 'typeorm';
import { AcademicRecordTrajectoryService } from './academic-record-trajectory.service';

describe('AcademicRecordTrajectoryService', () => {
  it('devuelve membresías activas y finalizadas con el profesorado histórico, sin fabricar notas', async () => {
    const query = jest.fn().mockResolvedValue([
      {
        membershipId: 'membership-1',
        academicYearId: 'year-1',
        academicYearName: '2026-2027',
        subjectAssignmentId: 'group-1',
        subjectId: 'subject-1',
        subjectName: 'Geografía e Historia',
        courseId: 'course-1',
        courseName: '2º ESO',
        groupName: 'Grupo B',
        effectiveFrom: new Date('2026-09-01T00:00:00.000Z'),
        effectiveTo: '2027-01-10',
        status: 'ended',
        teachers: [
          {
            teacherId: 'teacher-1',
            displayName: 'Ada Lovelace',
            role: 'primary',
            effectiveFrom: '2026-09-01',
            effectiveTo: '2026-11-03',
          },
          {
            teacherId: 'teacher-2',
            displayName: 'Grace Hopper',
            role: 'substitute',
            effectiveFrom: '2026-11-03',
            effectiveTo: null,
          },
        ],
      },
    ]);
    const service = new AcademicRecordTrajectoryService({
      query,
    } as unknown as DataSource);

    const result = await service.findForStudent('student-1', ' 2026-2027 ');

    expect(result).toEqual([
      expect.objectContaining({
        membershipId: 'membership-1',
        subjectName: 'Geografía e Historia',
        groupName: 'Grupo B',
        effectiveFrom: '2026-09-01',
        effectiveTo: '2027-01-10',
        status: 'ended',
        teachers: [
          expect.objectContaining({
            displayName: 'Ada Lovelace',
            effectiveTo: '2026-11-03',
          }),
          expect.objectContaining({
            displayName: 'Grace Hopper',
            effectiveFrom: '2026-11-03',
          }),
        ],
      }),
    ]);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['student-1', '2026-2027']);
    expect(sql).toContain("membership.status IN ('active', 'ended')");
    expect(sql).toContain('FROM subject_group_teachers link');
    expect(sql).toContain('membership."effectiveFrom" < link."effectiveTo"');
    expect(sql).not.toContain('academic_record_entries');
    expect(sql).not.toContain('centralized_grades');
  });

  it('mantiene la consulta limitada al alumno aunque se solicite toda su trayectoria', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const service = new AcademicRecordTrajectoryService({
      query,
    } as unknown as DataSource);

    await service.findForStudent('student-2');

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('membership."studentId" = $1');
    expect(sql).toContain('($2::text IS NULL OR academic_year.name = $2)');
    expect(params).toEqual(['student-2', null]);
  });
});
