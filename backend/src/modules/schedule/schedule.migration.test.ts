import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('migración 049 protege versión, día, intervalo y precisión al minuto', () => {
  const sql = readFileSync(
    resolve(process.cwd(), '../migrations/049_schedule_slot_optimistic_version.sql'),
    'utf8',
  );
  assert.match(sql, /updated_at timestamptz\(3\)/);
  assert.match(sql, /trg_bump_schedule_slot_updated_at/);
  assert.match(sql, /weekday BETWEEN 1 AND 7/);
  assert.match(sql, /interval '15 minutes'/);
  assert.match(sql, /interval '12 hours'/);
  assert.match(sql, /extract\(second FROM start_time\) = 0/);
  assert.match(sql, /Verificación 049 fallida/);
});
