export interface SubjectCoursePresentation {
  name: string;
  course?: { name?: string | null } | null;
}

export interface TeachingGroupCoursePresentation {
  /** Internal group name. It is intentionally excluded from the public label. */
  name?: string | null;
  subjectName?: string | null;
  courseName?: string | null;
  subject?: {
    name?: string | null;
    course?: { name?: string | null } | null;
  } | null;
}

export interface AcademicScheduleSubjectPresentation {
  name?: string | null;
  course?: { name?: string | null } | null;
}

export interface AcademicTransferGroupPresentation {
  /** Legacy/internal names are accepted for API compatibility but never shown. */
  name?: string | null;
  sourceGroupName?: string | null;
  subjectName?: string | null;
  courseName?: string | null;
}

export const unavailableCourseLabel = 'Curso no disponible';
export const unavailableSubjectLabel = 'Asignatura no disponible';
export const unavailableStudentLabel = 'Alumno no disponible';

export const studentDisplayNameOrUnavailable = (
  ...displayNames: Array<string | null | undefined>
): string =>
  displayNames.find(value => Boolean(value?.trim()))?.trim() ||
  unavailableStudentLabel;

export const formatAcademicDate = (value?: string | null): string => {
  if (!value) return '—';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '—';
};

export const formatAcademicValidity = (
  validFrom?: string | null,
  validTo?: string | null
): string =>
  `${formatAcademicDate(validFrom)} – ${formatAcademicDate(validTo)}`;

export const subjectOptionLabel = (
  subject: SubjectCoursePresentation
): string =>
  `${subject.name} · ${subject.course?.name || unavailableCourseLabel}`;

/**
 * Canonical label for a teaching group wherever the UI asks for
 * "Grupo docente". The internal group name must not be concatenated here:
 * legacy groups commonly use the subject name and would show it twice.
 */
export const teachingGroupOptionLabel = (
  group: TeachingGroupCoursePresentation,
  resolvedCourseName?: string | null
): string =>
  subjectOptionLabel({
    name: group.subjectName || group.subject?.name || unavailableSubjectLabel,
    course: {
      name:
        resolvedCourseName || group.courseName || group.subject?.course?.name,
    },
  });

/** Canonical label shared by the teacher, student and family schedules. */
export const academicScheduleGroupLabel = (
  subject?: AcademicScheduleSubjectPresentation | null
): string =>
  teachingGroupOptionLabel({
    subject: subject || undefined,
  });

/**
 * Transfer previews must never fall back to the mutable/internal group name.
 * Missing catalogue metadata remains explicit and non-technical.
 */
export const academicTransferGroupLabel = (
  group: AcademicTransferGroupPresentation
): string =>
  teachingGroupOptionLabel({
    subjectName: group.subjectName,
    courseName: group.courseName,
  });

export const teacherAcademicGroupHref = (subjectAssignmentId: string): string =>
  `/teacher/groups?groupId=${encodeURIComponent(subjectAssignmentId)}`;
