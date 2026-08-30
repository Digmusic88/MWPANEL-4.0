/**
 * Normaliza DNI, NIE, NIF o pasaporte sin aplicar reglas exclusivas de España.
 * Los documentos oficiales no necesitan espacios para identificarse; los
 * guiones y demás caracteres significativos se conservan.
 */
export function normalizeStudentDocumentNumber(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().replace(/\s+/g, '').toUpperCase();
  return normalized || null;
}
