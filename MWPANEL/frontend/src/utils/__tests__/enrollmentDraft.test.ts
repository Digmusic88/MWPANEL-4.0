import { describe, expect, it } from 'vitest';
import { sanitizeEnrollmentDraft } from '../enrollmentDraft';

describe('sanitizeEnrollmentDraft', () => {
  it('conserva los datos de matrícula pero elimina todas las contraseñas', () => {
    const original = {
      studentFirstName: 'Alumno',
      studentPassword: 'student-secret',
      primaryEmail: 'family@example.test',
      primaryPassword: 'primary-secret',
      secondaryPassword: 'secondary-secret',
      currentStep: 2,
    };

    expect(sanitizeEnrollmentDraft(original)).toEqual({
      studentFirstName: 'Alumno',
      primaryEmail: 'family@example.test',
      currentStep: 2,
    });
    expect(original.studentPassword).toBe('student-secret');
  });
});
