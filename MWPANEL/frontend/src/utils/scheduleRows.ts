import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
} from './scheduleTime';

export interface SchedulableSession {
  id: string;
  dayOfWeek: number;
  startTime?: string | null;
  endTime?: string | null;
  timeSlot?: {
    id?: string;
    startTime: string;
    endTime: string;
  } | null;
}

export interface ScheduleRow<T extends SchedulableSession> {
  key: string;
  time: string;
  [day: `day${number}`]: T[] | string;
}

const intervalKey = (session: SchedulableSession) =>
  `${scheduleDisplayTime(scheduleSessionStart(session))}-${scheduleDisplayTime(
    scheduleSessionEnd(session)
  )}`;

/**
 * Builds one row per real time interval and keeps the backend weekday contract
 * (Monday=1 ... Friday=5). Multiple simultaneous sessions remain visible.
 */
export function buildScheduleRows<T extends SchedulableSession>(
  sessions: T[]
): ScheduleRow<T>[] {
  const intervals = new Map<string, { startTime: string; endTime: string }>();
  sessions.forEach(session => {
    const startTime = scheduleSessionStart(session);
    const endTime = scheduleSessionEnd(session);
    if (!startTime || !endTime) return;
    intervals.set(intervalKey(session), { startTime, endTime });
  });

  return Array.from(intervals.entries())
    .sort(([, left], [, right]) =>
      left.startTime.localeCompare(right.startTime)
    )
    .map(([key, interval]) => {
      const row: ScheduleRow<T> = {
        key,
        time: `${scheduleDisplayTime(interval.startTime)}–${scheduleDisplayTime(interval.endTime)}`,
      };
      for (let day = 1; day <= 5; day += 1) {
        row[`day${day}`] = sessions
          .filter(session => {
            return session.dayOfWeek === day && intervalKey(session) === key;
          })
          .sort((left, right) => left.id.localeCompare(right.id));
      }
      return row;
    });
}
