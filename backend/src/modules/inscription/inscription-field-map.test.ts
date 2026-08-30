import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapFieldsToInscription } from './inscription-field-map';

const fields = (documentNumber: string): Record<string, string> => ({
  NOMBRERow1: 'Xavier',
  'PRIMER APELLIDORow1': 'Abadía López',
  // El nombre AcroForm es incorrecto: visualmente esta columna es el documento.
  'SEGUNDO APELLIDORow1': documentNumber,
  'DÍALUGAR Y FECHA DE NACIMIENTO': '9',
  'MESLUGAR Y FECHA DE NACIMIENTO': '2',
  'AÑOLUGAR Y FECHA DE NACIMIENTO': '2014',
});

test('mapea el documento del alumno sin contaminar sus apellidos', () => {
  const result = mapFieldsToInscription(fields(' 1234 5678-z '), null);

  assert.equal(result.student.firstName, 'Xavier');
  assert.equal(result.student.lastName, 'Abadía López');
  assert.equal(result.student.documentNumber, '12345678-Z');
  assert.equal(result.student.birthDate, '2014-02-09');
});

test('admite un pasaporte extranjero sin exigir formato de DNI español', () => {
  const result = mapFieldsToInscription(fields('pa 12-345'), null);

  assert.equal(result.student.lastName, 'Abadía López');
  assert.equal(result.student.documentNumber, 'PA12-345');
});
