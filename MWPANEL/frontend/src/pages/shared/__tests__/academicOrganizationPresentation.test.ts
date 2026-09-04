import { describe, expect, it } from 'vitest';
import {
  academicScheduleGroupLabel,
  academicTransferGroupLabel,
  formatAcademicDate,
  formatAcademicValidity,
  studentDisplayNameOrUnavailable,
  subjectOptionLabel,
  teachingGroupOptionLabel,
  teacherAcademicGroupHref,
  unavailableCourseLabel,
  unavailableStudentLabel,
} from '../academicOrganizationPresentation';

describe('academic organization presentation', () => {
  it('shows validity as day-month-year without exposing time data', () => {
    expect(formatAcademicDate('2026-09-01T00:00:00.000Z')).toBe('01-09-2026');
    expect(
      formatAcademicValidity(
        '2026-09-01T00:00:00.000Z',
        '2027-06-30T23:59:59.000Z'
      )
    ).toBe('01-09-2026 – 30-06-2027');
  });

  it('distinguishes subjects with the same name by course', () => {
    expect(
      subjectOptionLabel({
        name: 'Matemáticas',
        course: { name: '3º Primaria' },
      })
    ).toBe('Matemáticas · 3º Primaria');
    expect(
      subjectOptionLabel({
        name: 'Matemáticas',
        course: { name: '4º Primaria' },
      })
    ).toBe('Matemáticas · 4º Primaria');
  });

  it('uses an explicit fallback when a legacy subject has no course', () => {
    expect(subjectOptionLabel({ name: 'Materia histórica' })).toBe(
      `Materia histórica · ${unavailableCourseLabel}`
    );
    expect(formatAcademicDate('invalid-date')).toBe('—');
  });

  it('shows a teaching group only as subject and course without repeating its internal name', () => {
    expect(
      teachingGroupOptionLabel({
        name: 'Educación Física',
        subjectName: 'Educación Física',
        courseName: '1º de Primaria',
      })
    ).toBe('Educación Física · 1º de Primaria');

    expect(
      teachingGroupOptionLabel({
        name: 'Grupo de refuerzo A',
        subjectName: 'Geografía e Historia',
        subject: { course: { name: '2º de ESO' } },
      })
    ).toBe('Geografía e Historia · 2º de ESO');
  });

  it('accepts the resolved catalog course for legacy teaching groups', () => {
    expect(
      teachingGroupOptionLabel(
        {
          name: 'Conocimiento del Medio Natural, Social y Cultural',
          subjectName: 'Conocimiento del Medio Natural, Social y Cultural',
        },
        '3º de Primaria'
      )
    ).toBe(
      'Conocimiento del Medio Natural, Social y Cultural · 3º de Primaria'
    );
  });

  it('never uses a technical student identifier as a visual fallback', () => {
    expect(studentDisplayNameOrUnavailable(undefined, '  Lucía Pérez  ')).toBe(
      'Lucía Pérez'
    );
    expect(studentDisplayNameOrUnavailable(undefined, '')).toBe(
      unavailableStudentLabel
    );
  });

  it('uses the same subject-and-course label in every role schedule', () => {
    expect(
      academicScheduleGroupLabel({
        name: 'Geografía e Historia',
        course: { name: '2º de ESO' },
      })
    ).toBe('Geografía e Historia · 2º de ESO');
  });

  it('never exposes legacy internal group names in transfer labels', () => {
    expect(
      academicTransferGroupLabel({
        name: 'Educación Física - Educación Física - 1º de Primaria',
        sourceGroupName: 'hash-legacy-123',
        subjectName: 'Educación Física',
        courseName: '1º de Primaria',
      })
    ).toBe('Educación Física · 1º de Primaria');

    expect(
      academicTransferGroupLabel({
        name: 'hash-legacy-123',
        subjectName: 'Música',
      })
    ).toBe(`Música · ${unavailableCourseLabel}`);
  });

  it('opens the canonical teaching group by subject-assignment id', () => {
    expect(teacherAcademicGroupHref('assignment/id 1')).toBe(
      '/teacher/groups?groupId=assignment%2Fid%201'
    );
  });
});
