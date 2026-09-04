import type { AcademiaSlot } from '@/services/academiaService';
import { academiaWeeklyMinutes } from '@/services/academiaService';
import {
  scheduleSessionEnd,
  scheduleSessionStart,
  scheduleTimeToMinutes,
} from './scheduleTime';

interface AcademicScheduleSession {
  id: string;
  dayOfWeek: number;
  startTime?: string;
  endTime?: string;
  timeSlot?: { startTime?: string; endTime?: string } | null;
  subjectAssignment: { subject: { id: string } };
}

const uniqueById = <T extends { id: string }>(items: T[]): T[] =>
  Array.from(new Map((Array.isArray(items) ? items : []).map(item => [item.id, item])).values());

export const teacherScheduleStats = (
  academicSessions: AcademicScheduleSession[],
  afternoonSlots: AcademiaSlot[],
) => {
  const morning = uniqueById(academicSessions);
  const afternoon = uniqueById(afternoonSlots);
  const morningMinutes = morning.reduce((total, session) => {
    const start = scheduleTimeToMinutes(scheduleSessionStart(session));
    const end = scheduleTimeToMinutes(scheduleSessionEnd(session));
    return start !== null && end !== null && end > start
      ? total + end - start
      : total;
  }, 0);
  const afternoonMinutes = academiaWeeklyMinutes(afternoon);
  const morningSubjects = new Set(
    morning.map(session => session.subjectAssignment.subject.id).filter(Boolean),
  );
  const afternoonGroups = new Set(afternoon.map(slot => slot.groupId).filter(Boolean));
  const teachingDays = new Set([
    ...morning.map(session => session.dayOfWeek),
    ...afternoon.map(slot => slot.weekday),
  ]).size;

  return {
    sessionCount: morning.length + afternoon.length,
    morningSessionCount: morning.length,
    afternoonSessionCount: afternoon.length,
    teachingUnitCount: morningSubjects.size + afternoonGroups.size,
    morningSubjectCount: morningSubjects.size,
    afternoonGroupCount: afternoonGroups.size,
    teachingDays,
    morningMinutes,
    afternoonMinutes,
    totalMinutes: morningMinutes + afternoonMinutes,
  };
};
