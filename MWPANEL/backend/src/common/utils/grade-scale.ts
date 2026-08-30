/** Nota oficial interna del centro, siempre acotada a 0-100. */
export function toCenterGrade(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(Math.max(0, Math.min(100, numeric)) * 100) / 100;
}

/** Proyección proporcional LOMLOE 0-10; nunca sustituye la nota 0-100. */
export function toLomloeNumericGrade(centerGrade: unknown): number | null {
  const normalized = toCenterGrade(centerGrade);
  return normalized === null ? null : Math.round(normalized * 10) / 100;
}
