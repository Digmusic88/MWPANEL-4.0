export enum TeachingAssignmentStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  ENDED = 'ended',
  ARCHIVED = 'archived',
}

export enum TeachingGroupStatus {
  LEGACY = 'legacy',
  DRAFT = 'draft',
  ACTIVE = 'active',
  FINALIZED = 'finalized',
  ARCHIVED = 'archived',
}

export enum GroupTeacherRole {
  PRIMARY = 'primary',
  CO_TEACHER = 'co_teacher',
  SUBSTITUTE = 'substitute',
  SUPPORT = 'support',
}

export enum HistoricalMembershipStatus {
  ACTIVE = 'active',
  ENDED = 'ended',
  PENDING = 'pending',
  REJECTED = 'rejected',
}

export enum AcademicRecurrenceType {
  WEEKLY = 'weekly',
  ALTERNATING = 'alternating',
  FORTNIGHTLY = 'fortnightly',
  ONE_OFF = 'one_off',
}

export enum AcademicScheduleStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
  ARCHIVED = 'archived',
}

export enum ScheduleExceptionType {
  CANCELLATION = 'cancellation',
  ONE_OFF = 'one_off',
  RESCHEDULE = 'reschedule',
  ROOM_OVERRIDE = 'room_override',
  TEACHER_SUBSTITUTION = 'teacher_substitution',
}

export enum ConflictResourceType {
  STUDENT = 'student',
  TEACHER = 'teacher',
  CLASSROOM = 'classroom',
}

export enum TransferRequestStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
  STALE = 'stale',
}

export type WeekParity = 'A' | 'B';

export interface AuthenticatedAcademicActor {
  id: string;
  role: string;
}
