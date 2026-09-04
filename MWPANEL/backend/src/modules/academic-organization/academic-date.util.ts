const ACADEMIC_TIME_ZONE = 'Europe/Madrid';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const academicDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ACADEMIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function isValidCivilDate(value: string): boolean {
  if (!DATE_ONLY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function academicDateOnly(value: unknown): string {
  if (typeof value === 'string' && DATE_ONLY.test(value)) {
    if (isValidCivilDate(value)) return value;
    throw new RangeError('La fecha académica no es una fecha civil válida');
  }

  const parsed =
    value instanceof Date
      ? value
      : typeof value === 'string' &&
        ISO_TIMESTAMP.test(value) &&
        isValidCivilDate(value.slice(0, 10))
      ? new Date(value)
      : null;
  if (!parsed || !Number.isFinite(parsed.getTime())) {
    throw new RangeError(
      'La fecha académica debe ser YYYY-MM-DD, Date o un timestamp ISO con zona horaria'
    );
  }

  const parts = Object.fromEntries(
    academicDateFormatter
      .formatToParts(parsed)
      .filter(part => ['year', 'month', 'day'].includes(part.type))
      .map(part => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function todayAtSchool(timeZone = 'Europe/Madrid'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}
