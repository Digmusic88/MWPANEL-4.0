export interface AssessableValue {
  isAssessed: boolean;
  value?: string | number | null;
}

/** Una nota numérica de 0 es válida; solo null, undefined o cadena vacía son ausencia. */
export const isAssessmentPendingGrade = (assessment: AssessableValue): boolean => (
  assessment.isAssessed
  && (assessment.value === null || assessment.value === undefined || assessment.value === '')
);
