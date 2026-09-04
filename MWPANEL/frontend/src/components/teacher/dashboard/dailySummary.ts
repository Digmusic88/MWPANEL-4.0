interface DailySummaryInput {
  classesToday: number;
  attendancePending: number;
  gradingPending: number;
  nextActivity?: { subjectName: string; startTime: string } | null;
}

const countLabel = (value: number, singular: string, plural: string) => `${value} ${value === 1 ? singular : plural}`;

export function buildTeacherDailySummary(input: DailySummaryInput): string {
  const classes = countLabel(input.classesToday, 'clase', 'clases');
  const next = input.nextActivity
    ? ` Próxima actividad: ${input.nextActivity.subjectName}, a las ${input.nextActivity.startTime}.`
    : '';
  if (input.attendancePending === 0 && input.gradingPending === 0) {
    return `Hoy tienes ${classes} y todo al día.${next}`;
  }
  const attendance = countLabel(input.attendancePending, 'asistencia pendiente', 'asistencias pendientes');
  const grading = countLabel(input.gradingPending, 'prueba por corregir', 'pruebas por corregir');
  return `Hoy impartes ${classes}, tienes ${attendance} y ${grading}.${next}`;
}
