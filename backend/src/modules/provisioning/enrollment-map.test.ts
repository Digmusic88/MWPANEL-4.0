import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnrollmentDto, MapGuardian } from './enrollment-map';

const guardians: MapGuardian[] = [
  { fullName: 'María Gómez', email: 'maria@example.com', phone: '600000000', isPrimary: true },
];
const opts = {
  educationalLevelId: 'nivel', enrollmentNumber: '', studentPassword: 'Alumno123',
  primaryPassword: 'Tutor123', secondaryPassword: 'Tutor456',
};

test('incluye el documento del alumno al crear su cuenta en MW Panel', () => {
  const { dto, blockers } = buildEnrollmentDto(
    { firstName: 'Ana', lastName: 'Gómez', birthDate: '2017-05-03', documentNumber: '12345678Z' },
    guardians,
    opts,
  );

  assert.deepEqual(blockers, []);
  assert.equal(dto?.student.documentNumber, '12345678Z');
});
