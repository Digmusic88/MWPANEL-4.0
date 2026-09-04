export interface ScheduleIntervalLike {
  startTime?: string | null;
  endTime?: string | null;
  timeSlot?: {
    startTime?: string | null;
    endTime?: string | null;
  } | null;
}

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;

/** Converts a database/browser time into minutes since midnight. */
export const scheduleTimeToMinutes = (value?: string | null): number | null => {
  const match = String(value || '')
    .trim()
    .match(TIME_PATTERN);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
};

export const scheduleMinutesToTime = (minutes: number): string => {
  const bounded = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(bounded / 60)).padStart(2, '0')}:${String(
    bounded % 60
  ).padStart(2, '0')}`;
};

/** Canonical session times win; timeSlot remains a read-only legacy fallback. */
export const scheduleSessionStart = (session: ScheduleIntervalLike): string =>
  session.startTime || session.timeSlot?.startTime || '';

export const scheduleSessionEnd = (session: ScheduleIntervalLike): string =>
  session.endTime || session.timeSlot?.endTime || '';

export const scheduleSessionInterval = (
  session: ScheduleIntervalLike
): { start: number; end: number } | null => {
  const start = scheduleTimeToMinutes(scheduleSessionStart(session));
  const end = scheduleTimeToMinutes(scheduleSessionEnd(session));
  return start !== null && end !== null && end > start ? { start, end } : null;
};

export const scheduleDisplayTime = (value?: string | null): string =>
  String(value || '').slice(0, 5);

export const isScheduleIntervalCoveredByWindows = (
  start: number,
  end: number,
  windows: Array<{ startTime: string; endTime: string }>
): boolean => {
  if (end <= start) return false;
  const intervals = windows
    .flatMap(window => {
      const windowStart = scheduleTimeToMinutes(window.startTime);
      const windowEnd = scheduleTimeToMinutes(window.endTime);
      return windowStart !== null &&
        windowEnd !== null &&
        windowEnd > windowStart
        ? [{ start: windowStart, end: windowEnd }]
        : [];
    })
    .sort((left, right) => left.start - right.start || left.end - right.end);
  let coveredUntil = start;
  for (const interval of intervals) {
    if (interval.end <= coveredUntil) continue;
    if (interval.start > coveredUntil) return false;
    coveredUntil = Math.max(coveredUntil, interval.end);
    if (coveredUntil >= end) return true;
  }
  return false;
};
