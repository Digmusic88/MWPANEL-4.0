import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AcademicRecurrenceType,
  ConflictResourceType,
} from '../academic-organization.types';

export interface EffectiveOccurrenceOverride {
  date: string;
  /**
   * Una reprogramación o sesión puntual añade una ocurrencia real. Los
   * overrides de aula/profesor solo modifican una ocurrencia base existente.
   */
  createsOccurrence?: boolean;
  allowOnNonTeachingDay?: boolean;
  startTime?: string;
  endTime?: string;
  classroomId?: string | null;
  teacherIds?: string[];
  studentIds?: string[];
}

export interface EffectiveResourceWindow {
  id: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface EffectiveSchedulePattern {
  sessionId: string;
  subjectAssignmentId: string;
  academicYearId: string;
  dayOfWeek: number;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  timezone?: string;
  recurrenceType: AcademicRecurrenceType;
  recurrenceAnchorDate?: string | null;
  occurrenceDate?: string | null;
  weekParity?: 'A' | 'B' | null;
  classroomId?: string | null;
  teacherIds: string[];
  studentIds: string[];
  teacherWindows?: EffectiveResourceWindow[];
  studentWindows?: EffectiveResourceWindow[];
  nonTeachingDates?: string[];
  cancelledDates?: string[];
  occurrenceOverrides?: EffectiveOccurrenceOverride[];
}

export interface ConflictAuthorization {
  id: string;
  resourceType: ConflictResourceType;
  resourceId: string;
  subjectAssignmentId: string;
  conflictingSubjectAssignmentId?: string | null;
  validFrom: string;
  validTo: string;
}

export interface AcademicConflictRecord {
  type: ConflictResourceType;
  resourceId: string;
  candidateSessionId: string;
  existingSessionId: string;
  candidateSubjectAssignmentId: string;
  conflictingSubjectAssignmentId: string;
  overlapDate: string;
  startTime: string;
  endTime: string;
  conflictingStartTime: string;
  conflictingEndTime: string;
  authorized: boolean;
  blocking: boolean;
  exceptionId?: string;
}

export interface EffectiveOccurrence {
  date: string;
  startTime: string;
  endTime: string;
  classroomId: string | null;
  teacherIds: string[];
  studentIds: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SCAN_DAYS = 800;

function parseDate(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || formatDate(date) !== value) {
    throw new BadRequestException(`Fecha inválida: ${value}`);
  }
  return date;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function minutes(value: string): number {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value || '');
  if (!match) throw new BadRequestException(`Hora inválida: ${value}`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);
  if (hour > 23 || minute > 59 || second !== 0) {
    throw new BadRequestException(
      `Hora inválida: ${value}. El horario se define al minuto exacto`
    );
  }
  return hour * 60 + minute;
}

function intervalsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return minutes(startA) < minutes(endB) && minutes(startB) < minutes(endA);
}

function intersects(left: string[], right: string[]): string[] {
  const rightSet = new Set(right);
  return [...new Set(left)].filter(id => rightSet.has(id));
}

function dateInside(value: string, start: string, end: string): boolean {
  return value >= start && value <= end;
}

function resourcesAt(
  fallback: string[],
  windows: EffectiveResourceWindow[] | undefined,
  date: string
): string[] {
  if (!windows) return fallback;
  return windows
    .filter(
      window =>
        date >= window.effectiveFrom &&
        (!window.effectiveTo || date < window.effectiveTo)
    )
    .map(window => window.id);
}

function weeksBetween(anchor: string, date: string): number {
  return Math.floor(
    (parseDate(date).getTime() - parseDate(anchor).getTime()) / (7 * DAY_MS)
  );
}

function baseOccurs(pattern: EffectiveSchedulePattern, date: string): boolean {
  if (!dateInside(date, pattern.startDate, pattern.endDate)) return false;
  if (pattern.recurrenceType === AcademicRecurrenceType.ONE_OFF) {
    return pattern.occurrenceDate === date;
  }
  // JS: domingo=0, lunes=1... coincide con el enum existente 1..5.
  if (parseDate(date).getUTCDay() !== pattern.dayOfWeek) return false;
  if (pattern.recurrenceType === AcademicRecurrenceType.WEEKLY) return true;
  // recurrenceAnchorDate representa el inicio de una semana A del centro, no
  // necesariamente la primera ocurrencia de la serie. A ocupa desplazamientos
  // pares y B desplazamientos impares respecto a esa semana común.
  const anchor = pattern.recurrenceAnchorDate || pattern.startDate;
  const weeks = weeksBetween(anchor, date);
  const expectedParity = pattern.weekParity === 'B' ? 1 : 0;
  return weeks >= 0 && Math.abs(weeks % 2) === expectedParity;
}

function occurrencesOn(
  pattern: EffectiveSchedulePattern,
  date: string
): EffectiveOccurrence[] {
  const cancelled = new Set(pattern.cancelledDates || []);
  const overrides = (pattern.occurrenceOverrides || []).filter(
    item => item.date === date
  );
  const modifiers = overrides.filter(item => !item.createsOccurrence);
  const additions = overrides.filter(item => item.createsOccurrence);
  const occurrences: EffectiveOccurrence[] = [];

  const occurrenceFrom = (
    override?: EffectiveOccurrenceOverride
  ): EffectiveOccurrence => ({
    date,
    startTime: override?.startTime || pattern.startTime,
    endTime: override?.endTime || pattern.endTime,
    classroomId:
      override?.classroomId === undefined
        ? pattern.classroomId || null
        : override.classroomId,
    teacherIds:
      override?.teacherIds ||
      resourcesAt(pattern.teacherIds, pattern.teacherWindows, date),
    studentIds:
      override?.studentIds ||
      resourcesAt(pattern.studentIds, pattern.studentWindows, date),
  });

  const baseIsEffective = baseOccurs(pattern, date) && !cancelled.has(date);

  // El calendario cancela la ocurrencia base. Solo una reprogramación o sesión
  // puntual administrativa, marcada de forma explícita y auditable, puede
  // crear una ocurrencia en un día no lectivo; un override parcial no la revive.
  if (new Set(pattern.nonTeachingDates || []).has(date)) {
    const explicitBaseOverride = modifiers.find(
      item => item.allowOnNonTeachingDay
    );
    if (baseIsEffective && explicitBaseOverride) {
      occurrences.push(occurrenceFrom(explicitBaseOverride));
    }
    for (const override of additions.filter(
      item => item.allowOnNonTeachingDay
    )) {
      occurrences.push(occurrenceFrom(override));
    }
    return occurrences;
  }

  if (baseIsEffective) {
    occurrences.push(occurrenceFrom(modifiers[0]));
  }
  for (const override of additions) {
    occurrences.push(occurrenceFrom(override));
  }
  return occurrences;
}

function scanBounds(
  left: EffectiveSchedulePattern,
  right: EffectiveSchedulePattern
): [Date, Date] | null {
  const extraDates = [
    ...(left.occurrenceOverrides || []).map(item => item.date),
    ...(right.occurrenceOverrides || []).map(item => item.date),
  ];
  const start = [left.startDate, right.startDate, ...extraDates].sort()[0];
  const end = [left.endDate, right.endDate, ...extraDates].sort().slice(-1)[0];
  const parsedStart = parseDate(start);
  const parsedEnd = parseDate(end);
  const days = Math.floor(
    (parsedEnd.getTime() - parsedStart.getTime()) / DAY_MS
  );
  if (days < 0) return null;
  if (days > MAX_SCAN_DAYS) {
    throw new BadRequestException(
      'El periodo horario supera el máximo seguro de 800 días'
    );
  }
  return [parsedStart, parsedEnd];
}

function findAuthorization(
  authorizations: ConflictAuthorization[],
  type: ConflictResourceType,
  resourceId: string,
  candidateGroupId: string,
  existingGroupId: string,
  date: string
): ConflictAuthorization | undefined {
  return authorizations.find(item => {
    if (item.resourceType !== type || item.resourceId !== resourceId)
      return false;
    if (!dateInside(date, item.validFrom, item.validTo)) return false;
    const direct =
      item.subjectAssignmentId === candidateGroupId &&
      (!item.conflictingSubjectAssignmentId ||
        item.conflictingSubjectAssignmentId === existingGroupId);
    const reverse =
      item.subjectAssignmentId === existingGroupId &&
      item.conflictingSubjectAssignmentId === candidateGroupId;
    return direct || reverse;
  });
}

@Injectable()
export class AcademicConflictEngineService {
  /**
   * Resuelve la ocurrencia real de una serie en una fecha concreta aplicando
   * calendario no lectivo, cancelaciones y reprogramaciones. Es la misma
   * fuente usada por el detector de conflictos y por la asistencia por sesión.
   */
  resolveOccurrencesOn(
    pattern: EffectiveSchedulePattern,
    date: string
  ): EffectiveOccurrence[] {
    this.validatePattern(pattern);
    parseDate(date);
    return occurrencesOn(pattern, date);
  }

  validatePattern(pattern: EffectiveSchedulePattern): void {
    parseDate(pattern.startDate);
    parseDate(pattern.endDate);
    if (pattern.endDate < pattern.startDate) {
      throw new BadRequestException(
        'La fecha final debe ser igual o posterior a la inicial'
      );
    }
    if (minutes(pattern.startTime) >= minutes(pattern.endTime)) {
      throw new BadRequestException(
        'La hora final debe ser posterior a la inicial'
      );
    }
    if (pattern.recurrenceType === AcademicRecurrenceType.ONE_OFF) {
      if (
        !pattern.occurrenceDate ||
        !dateInside(pattern.occurrenceDate, pattern.startDate, pattern.endDate)
      ) {
        throw new BadRequestException(
          'La sesión puntual necesita una fecha dentro de su vigencia'
        );
      }
    } else if (
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(pattern.recurrenceType) &&
      !pattern.recurrenceAnchorDate
    ) {
      throw new BadRequestException(
        'La recurrencia necesita una fecha de anclaje'
      );
    }
    if (
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(pattern.recurrenceType) &&
      !pattern.weekParity
    ) {
      throw new BadRequestException(
        'La recurrencia alterna o quincenal necesita semana A o B'
      );
    }
    for (const override of pattern.occurrenceOverrides || []) {
      parseDate(override.date);
      const startTime = override.startTime || pattern.startTime;
      const endTime = override.endTime || pattern.endTime;
      if (minutes(startTime) >= minutes(endTime)) {
        throw new BadRequestException(
          'La hora final de una excepción debe ser posterior a la inicial'
        );
      }
    }
  }

  detectConflicts(
    candidate: EffectiveSchedulePattern,
    existing: EffectiveSchedulePattern[],
    authorizations: ConflictAuthorization[] = []
  ): AcademicConflictRecord[] {
    this.validatePattern(candidate);
    const conflicts: AcademicConflictRecord[] = [];
    const seen = new Set<string>();

    for (const other of existing) {
      if (other.sessionId === candidate.sessionId) continue;
      if (other.academicYearId !== candidate.academicYearId) continue;
      this.validatePattern(other);
      const bounds = scanBounds(candidate, other);
      if (!bounds) continue;

      for (
        let cursor = bounds[0];
        cursor <= bounds[1];
        cursor = new Date(cursor.getTime() + DAY_MS)
      ) {
        const date = formatDate(cursor);
        const candidateOccurrences = occurrencesOn(candidate, date);
        const otherOccurrences = occurrencesOn(other, date);
        if (!candidateOccurrences.length || !otherOccurrences.length) continue;

        for (const candidateOccurrence of candidateOccurrences) {
          for (const otherOccurrence of otherOccurrences) {
            if (
              !intervalsOverlap(
                candidateOccurrence.startTime,
                candidateOccurrence.endTime,
                otherOccurrence.startTime,
                otherOccurrence.endTime
              )
            ) {
              continue;
            }

            const resources: Array<[ConflictResourceType, string]> = [];
            for (const id of intersects(
              candidateOccurrence.studentIds,
              otherOccurrence.studentIds
            )) {
              resources.push([ConflictResourceType.STUDENT, id]);
            }
            for (const id of intersects(
              candidateOccurrence.teacherIds,
              otherOccurrence.teacherIds
            )) {
              resources.push([ConflictResourceType.TEACHER, id]);
            }
            if (
              candidateOccurrence.classroomId &&
              candidateOccurrence.classroomId === otherOccurrence.classroomId
            ) {
              resources.push([
                ConflictResourceType.CLASSROOM,
                candidateOccurrence.classroomId,
              ]);
            }

            for (const [type, resourceId] of resources) {
              const key = `${type}:${resourceId}:${other.sessionId}:${date}`;
              if (seen.has(key)) continue;
              seen.add(key);
              const authorization = findAuthorization(
                authorizations,
                type,
                resourceId,
                candidate.subjectAssignmentId,
                other.subjectAssignmentId,
                date
              );
              conflicts.push({
                type,
                resourceId,
                candidateSessionId: candidate.sessionId,
                existingSessionId: other.sessionId,
                candidateSubjectAssignmentId: candidate.subjectAssignmentId,
                conflictingSubjectAssignmentId: other.subjectAssignmentId,
                overlapDate: date,
                startTime: candidateOccurrence.startTime,
                endTime: candidateOccurrence.endTime,
                conflictingStartTime: otherOccurrence.startTime,
                conflictingEndTime: otherOccurrence.endTime,
                authorized: Boolean(authorization),
                blocking: !authorization,
                exceptionId: authorization?.id,
              });
            }
          }
        }
      }
    }
    return conflicts;
  }
}
