import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStudentDocumentNumber } from './student-document-number';

test('normaliza documento de alumno y convierte vacíos en null', () => {
  assert.equal(normalizeStudentDocumentNumber('  x 123-45 z  '), 'X123-45Z');
  assert.equal(normalizeStudentDocumentNumber('   '), null);
  assert.equal(normalizeStudentDocumentNumber(null), null);
});
