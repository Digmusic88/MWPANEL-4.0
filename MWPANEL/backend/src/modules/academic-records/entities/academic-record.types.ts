/**
 * Nombre de curso persistido (por ejemplo, `2026-2027`). Los cursos disponibles
 * pertenecen a `academic_years`; no deben codificarse en el binario porque el
 * catálogo crece en cada cierre de curso.
 */
export type AcademicYear = string;

export enum AcademicPeriod {
  FIRST_TRIMESTER = 'first_trimester',
  SECOND_TRIMESTER = 'second_trimester',
  THIRD_TRIMESTER = 'third_trimester',
  FIRST_SEMESTER = 'first_semester',
  SECOND_SEMESTER = 'second_semester',
  ANNUAL = 'annual',
}

export enum RecordStatus {
  ACTIVE = 'active',           // Expediente activo
  COMPLETED = 'completed',     // Año completado
  TRANSFERRED = 'transferred', // Estudiante transferido
  ARCHIVED = 'archived',       // Archivado
}

export enum EntryType {
  ACADEMIC = 'academic',         // Entrada académica (calificaciones)
  ATTENDANCE = 'attendance',     // Registro de asistencia
  BEHAVIORAL = 'behavioral',     // Registro de comportamiento
  ACHIEVEMENT = 'achievement',   // Logro o reconocimiento
  DISCIPLINARY = 'disciplinary', // Acción disciplinaria
  MEDICAL = 'medical',          // Registro médico
  OTHER = 'other',              // Otro tipo
}

export enum GradeType {
  EXAM = 'exam',               // Examen
  QUIZ = 'quiz',               // Quiz o prueba corta
  HOMEWORK = 'homework',       // Tarea
  PROJECT = 'project',         // Proyecto
  PARTICIPATION = 'participation', // Participación
  ATTENDANCE = 'attendance',   // Asistencia
  FINAL = 'final',            // Examen final
  MIDTERM = 'midterm',        // Examen parcial
  ASSIGNMENT = 'assignment',   // Asignación
  OTHER = 'other',            // Otro
}
