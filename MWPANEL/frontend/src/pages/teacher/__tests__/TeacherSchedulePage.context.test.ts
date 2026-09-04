import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import {
  latestTeacherSessionOccurrenceDate,
  teacherScheduleContextLinks,
} from '../TeacherSchedulePage';

describe('TeacherSchedulePage contextual links', () => {
  it('abre grupo, sesión de asistencia, cuaderno y recursos de la asignatura concreta', () => {
    const links = teacherScheduleContextLinks({
      id: 'session-2',
      dayOfWeek: 2,
      subjectAssignment: {
        id: 'assignment-1',
        subject: { id: 'subject-1' },
      },
      academicYear: { id: 'year-1' },
    } as any);

    expect(links.group).toBe('/teacher/groups?groupId=assignment-1');
    expect(links.attendance).toContain('/teacher/attendance?');
    expect(links.attendance).toContain('subjectAssignmentId=assignment-1');
    expect(links.attendance).toContain('academicYearId=year-1');
    expect(links.attendance).toContain('sessionId=session-2');
    expect(links.gradebook).toBe(
      '/teacher/cuaderno?subjectAssignmentId=assignment-1&academicYearId=year-1'
    );
    expect(links.resources).toBe(
      '/teacher/lessons?subjectId=subject-1&academicYearId=year-1'
    );
  });

  it('elige la última ocurrencia no futura del mismo día semanal', () => {
    expect(latestTeacherSessionOccurrenceDate(1, dayjs('2026-09-02'))).toBe(
      '2026-08-31'
    );
    expect(latestTeacherSessionOccurrenceDate(3, dayjs('2026-09-02'))).toBe(
      '2026-09-02'
    );
  });
});
