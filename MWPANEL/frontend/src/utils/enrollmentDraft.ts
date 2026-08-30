const SENSITIVE_ENROLLMENT_FIELDS = [
  'studentPassword',
  'primaryPassword',
  'secondaryPassword',
] as const;

/** Devuelve una copia apta para almacenamiento local, sin credenciales. */
export function sanitizeEnrollmentDraft<T extends Record<string, unknown>>(values: T): Omit<T, typeof SENSITIVE_ENROLLMENT_FIELDS[number]> {
  const sanitized = { ...values };
  for (const field of SENSITIVE_ENROLLMENT_FIELDS) delete sanitized[field];
  return sanitized;
}
