import { academicDateOnly } from '../academic-organization/academic-date.util';

export interface ScheduleOccurrenceInput {
  startDate: unknown;
  endDate: unknown;
  dayOfWeek: number;
  recurrenceType?: string | null;
  weekParity?: 'A' | 'B' | null;
  recurrenceAnchorDate?: unknown;
  occurrenceDate?: unknown;
}

function safeAcademicDate(value: unknown): string | null {
  try {
    return academicDateOnly(value);
  } catch {
    return null;
  }
}

/**
 * Resuelve si una sesión de horario tiene lugar en `date`, aplicando las
 * reglas de recurrencia (weekly/alternating/fortnightly/one_off) y el rango
 * startDate/endDate. Compartida por SchedulesService y TeacherAccessService
 * para que la aritmética de paridad de semanas no pueda divergir entre ambos.
 */
export function scheduleSessionOccursOnDate(
  session: ScheduleOccurrenceInput,
  date: string
): boolean {
  const startDate = safeAcademicDate(session.startDate);
  const endDate = safeAcademicDate(session.endDate);
  if (!startDate || !endDate || date < startDate || date > endDate) {
    return false;
  }

  const recurrenceType = session.recurrenceType || 'weekly';
  if (recurrenceType === 'one_off') {
    return safeAcademicDate(session.occurrenceDate) === date;
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.getUTCDay() !== Number(session.dayOfWeek)
  ) {
    return false;
  }
  if (recurrenceType === 'weekly') return true;

  const anchor = safeAcademicDate(session.recurrenceAnchorDate) || startDate;
  const parsedAnchor = new Date(`${anchor}T00:00:00.000Z`);
  const weeks = Math.floor(
    (parsedDate.getTime() - parsedAnchor.getTime()) / (7 * 24 * 60 * 60 * 1000)
  );
  const expectedParity = session.weekParity === 'B' ? 1 : 0;
  return weeks >= 0 && Math.abs(weeks % 2) === expectedParity;
}
