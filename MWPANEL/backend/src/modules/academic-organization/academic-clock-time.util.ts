/**
 * Academic schedules are minute-precise. The database may serialise a time as
 * HH:mm:00. Accepting the shorter HTML-time representation while rejecting
 * non-zero seconds keeps DTOs, hashes, conflict checks and the editor on the
 * same granularity.
 */
export const ACADEMIC_CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;

export function normalizeAcademicClockTime(value: unknown): unknown {
  if (typeof value !== 'string' || !ACADEMIC_CLOCK_TIME.test(value)) {
    return value;
  }
  return value.length === 5 ? `${value}:00` : value;
}

export function normalizeAcademicClockTimeString(value: string): string {
  return normalizeAcademicClockTime(value) as string;
}

export function academicClockMinutes(value: string): number {
  if (!ACADEMIC_CLOCK_TIME.test(value)) {
    throw new RangeError(
      `Hora académica inválida: ${value}. El horario se define al minuto exacto`
    );
  }
  const [hours, minutes] = value.split(':');
  return Number(hours) * 60 + Number(minutes);
}

export function isAcademicClockIntervalCovered(
  startTime: string,
  endTime: string,
  slots: Array<{ startTime: string; endTime: string }>
): boolean {
  const requestedStart = academicClockMinutes(startTime);
  const requestedEnd = academicClockMinutes(endTime);
  let coveredUntil = requestedStart;
  const ordered = [...slots].sort(
    (left, right) =>
      academicClockMinutes(left.startTime) -
        academicClockMinutes(right.startTime) ||
      academicClockMinutes(left.endTime) - academicClockMinutes(right.endTime)
  );
  for (const slot of ordered) {
    const slotStart = academicClockMinutes(slot.startTime);
    const slotEnd = academicClockMinutes(slot.endTime);
    if (slotEnd <= coveredUntil) continue;
    if (slotStart > coveredUntil) return false;
    coveredUntil = Math.max(coveredUntil, slotEnd);
    if (coveredUntil >= requestedEnd) return true;
  }
  return coveredUntil >= requestedEnd;
}
