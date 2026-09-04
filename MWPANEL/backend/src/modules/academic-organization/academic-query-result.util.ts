/**
 * TypeORM 0.3.31 returns PostgreSQL UPDATE/DELETE queries as
 * `[rows, affectedRowCount]`, while INSERT/SELECT and older test doubles return
 * the rows array directly. Keep that driver detail out of the domain services.
 */
export function academicMutationRows<T>(result: unknown): T[] {
  if (!Array.isArray(result)) return [];

  if (
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  ) {
    return result[0] as T[];
  }

  return result as T[];
}
