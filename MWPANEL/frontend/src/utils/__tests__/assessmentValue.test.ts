import { describe, expect, it } from 'vitest';
import { isAssessmentPendingGrade } from '../assessmentValue';

describe('isAssessmentPendingGrade', () => {
  it.each([0, '0', 100, '75'])('conserva %j como calificación existente', value => {
    expect(isAssessmentPendingGrade({ isAssessed: true, value })).toBe(false);
  });

  it.each([null, undefined, ''])('trata %j como ausencia', value => {
    expect(isAssessmentPendingGrade({ isAssessed: true, value })).toBe(true);
  });

  it('no solicita calificación para una evaluación aún no realizada', () => {
    expect(isAssessmentPendingGrade({ isAssessed: false })).toBe(false);
  });
});
