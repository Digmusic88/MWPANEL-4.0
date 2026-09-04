import apiClient from './apiClient';

export type AcademicOrganizationStatus =
  | 'draft'
  | 'active'
  | 'suspended'
  | 'ended'
  | 'finalized'
  | 'archived'
  | 'legacy';

export interface AcademicSummary {
  academicYearId: string;
  counts: {
    teachingAssignments: number;
    groups: number;
    activeMemberships: number;
    sessions: number;
    pendingTransfers: number;
    openMigrationIssues: number;
    deadLetterEvents?: number;
  };
  warnings: Array<{ code: string; count: number; message: string }>;
}

export type MembershipMigrationIssueStatus =
  | 'open'
  | 'resolved'
  | 'ignored_with_reason';

export type MembershipMigrationResolutionAction =
  | 'assign_existing_group'
  | 'reconstruct_missing_group'
  | 'ignore_with_reason';

export interface MembershipMigrationCompatibleGroup {
  id: string;
  name: string;
  organizationStatus: AcademicOrganizationStatus;
  organizationVersion: number;
  validFrom: string;
  validTo: string;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subjectName: string;
  courseName?: string | null;
  classGroupId: string;
  classGroupName: string;
  academicYearId: string;
}

export interface MembershipMigrationIssue {
  id: string;
  sourceTable: string;
  sourceRecordId: string;
  reason: string;
  status: MembershipMigrationIssueStatus;
  createdAt: string;
  sourceCreatedAt: string;
  weeklyHours: number;
  student: { id: string; name: string; accountActive: boolean };
  teacher: { id: string; name: string };
  subject: { id: string; name: string; courseName?: string | null };
  baseClassGroup: { id: string; name: string };
  academicYear: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  };
  compatibleGroups?: MembershipMigrationCompatibleGroup[];
  equivalentOpenIssueCount?: number;
  equivalentStudentCount?: number;
  equivalentInactiveStudentCount?: number;
  equivalentIssues?: MembershipMigrationIssue[];
}

export interface MembershipMigrationResolutionPayload {
  action: MembershipMigrationResolutionAction;
  targetSubjectAssignmentId?: string;
  effectiveFrom?: string;
  reason: string;
}

export interface MembershipMigrationResolutionPreview {
  previewHash: string;
  action: MembershipMigrationResolutionAction;
  issue: MembershipMigrationIssue;
  equivalentIssues: MembershipMigrationIssue[];
  compatibleGroups: MembershipMigrationCompatibleGroup[];
  targetGroup: MembershipMigrationCompatibleGroup | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  historicalResolution: boolean;
  affected: {
    issues: number;
    students: number;
    inactiveStudentAccounts: number;
    membershipsToCreate: number;
    createsTeachingAssignment: boolean;
    createsTeachingGroup: boolean;
  };
  blockers: Array<{
    code: string;
    message: string;
    studentId?: string;
    studentName?: string;
  }>;
  warnings: string[];
  canConfirm: boolean;
}

export interface TeachingAssignment {
  id: string;
  academicYearId: string;
  subjectId: string;
  subjectName?: string;
  subjectColor?: string | null;
  courseId?: string;
  courseName?: string;
  teacherId: string;
  teacherDisplayName?: string;
  subject?: {
    id: string;
    name: string;
    color?: string | null;
    courseId?: string;
    course?: { id?: string; name?: string };
  };
  teacher?: {
    id: string;
    displayName?: string;
    user?: { profile?: { firstName?: string; lastName?: string } };
  };
  status: AcademicOrganizationStatus;
  validFrom: string;
  validTo: string;
  canCreateGroups: boolean;
  canManageMemberships: boolean;
  canManageSchedule: boolean;
  version: number;
  classGroupIds?: string[];
  timeSlotIds?: string[];
  classroomIds?: string[];
}

export interface TeachingGroupListItem {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  subjectColor?: string | null;
  courseId?: string;
  courseName?: string;
  subject?: {
    id: string;
    name: string;
    color?: string | null;
    courseId?: string;
    course?: { id?: string; name?: string };
  };
  academicYearId: string;
  teachingAssignmentId?: string;
  permissions?: {
    createGroups?: boolean;
    manageMemberships?: boolean;
    manageSchedule?: boolean;
  };
  status: AcademicOrganizationStatus;
  version: number;
  validFrom: string;
  validTo: string;
  teachers: Array<{
    id: string;
    teacherId?: string;
    displayName?: string;
    role?: string;
  }>;
  studentCount: number;
  sessionCount: number;
  weeklyHours?: number;
  baseClassGroupIds?: string[];
}

export interface AcademicSession extends Omit<
  SessionDraft,
  'startTime' | 'endTime'
> {
  id: string;
  version: number;
  status: AcademicOrganizationStatus | 'cancelled' | 'completed';
  groupName?: string;
  subjectName?: string;
  subjectColor?: string | null;
  classroomName?: string;
  subjectAssignment?: { id?: string; name?: string };
  timeSlot?: {
    id?: string;
    name?: string;
    startTime?: string;
    endTime?: string;
  };
  classroom?: { id?: string; name?: string };
  startTime?: string;
  endTime?: string;
}

export type GroupTeacherRole =
  | 'primary'
  | 'co_teacher'
  | 'substitute'
  | 'support';

export interface GroupTeacherLink {
  id: string;
  teacherId: string;
  displayName?: string;
  role: GroupTeacherRole;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: 'active' | 'ended' | 'revoked';
  version: number;
}

export interface AcademicMutationResult<T> {
  entity?: T;
  membership?: T;
  teacherLink?: T;
  groupVersion?: number;
  correlationId?: string;
  version?: number;
  status?: string;
}

export interface AcademicClassSessionInput {
  classroomId: string;
  timeSlotId?: string;
  startTime: string;
  endTime: string;
  dayOfWeek: number;
}

export interface CreateAcademicClassInput {
  academicYearId: string;
  subjectId: string;
  teacherId: string;
  baseClassGroupIds: string[];
  groupName: string;
  sessions: AcademicClassSessionInput[];
  startDate: string;
  endDate: string;
  recurrenceType: 'weekly' | 'alternating' | 'fortnightly' | 'one_off';
  weekParity?: 'A' | 'B';
  recurrenceAnchorDate?: string;
  occurrenceDate?: string;
  timezone?: 'Europe/Madrid';
  reason: string;
}

export interface AcademicClassCreationResult {
  assignment: TeachingAssignment;
  group: TeachingGroupListItem & { organizationVersion?: number };
  session: AcademicSession & { groupVersion?: number };
  sessions: Array<AcademicSession & { groupVersion?: number }>;
  impact: SessionImpact;
  impacts: SessionImpact[];
  correlationId: string;
}

export interface GroupMembership {
  id: string;
  studentId: string;
  displayName?: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: 'active' | 'ended' | 'pending' | 'rejected';
  isInferred?: boolean;
  version: number;
}

export interface GroupContext {
  group: TeachingGroupListItem;
  permissions: {
    viewRoster: boolean;
    manageMemberships: boolean;
    manageSchedule: boolean;
    manageTeachers?: boolean;
    viewAudit: boolean;
  };
  summary: { studentCount: number; sessionCount: number };
  teachers: GroupTeacherLink[];
  sessions: AcademicSession[];
  memberships: GroupMembership[];
}

export interface StudentPoolConflict {
  type: 'student' | 'teacher' | 'classroom';
  resourceId: string;
  sourceGroup?: {
    id: string;
    name: string;
    subjectName?: string;
    courseName?: string | null;
    teacherName?: string;
  };
  dayOfWeek?: number;
  startTime?: string;
  endTime?: string;
  conflictingStartTime?: string;
  conflictingEndTime?: string;
  overlapDate?: string;
  authorized?: boolean;
  blocking?: boolean;
}

export interface StudentPoolItem {
  id: string;
  displayName: string;
  courseId?: string;
  classGroupIds: string[];
  alreadyMember: boolean;
  available: boolean;
  conflicts: StudentPoolConflict[];
}

export interface MembershipPreview {
  previewHash: string;
  targetGroup: {
    id: string;
    version: number;
    name?: string;
    subjectName?: string;
    courseName?: string | null;
  };
  student: { id: string; displayName: string };
  conflicts: StudentPoolConflict[];
  sourceGroupIds: string[];
  sourceGroups: Array<{
    id: string;
    name: string;
    subjectId: string;
    subjectName: string;
    courseName?: string | null;
    teacherUserId?: string | null;
    teacherName?: string;
    cause: 'same_subject' | 'schedule_conflict' | 'both';
  }>;
  requiresApproval: boolean;
  directTransferAllowed: boolean;
  affected: {
    groups: number;
    teachers: number;
    students: number;
    families: number;
  };
}

export interface MembershipConfirmation {
  status: 'cancelled' | 'completed' | 'pending_approval';
  transferId?: string;
  requestId?: string;
  closedMembershipIds?: string[];
  membershipId?: string;
  correlationId?: string;
}

export interface BatchMembershipPreviewItem {
  studentId: string;
  student?: { id: string; displayName?: string };
  displayName?: string;
  actionable?: boolean;
  alreadyMember?: boolean;
  requiresApproval: boolean;
  conflicts?: StudentPoolConflict[];
  sourceGroupIds?: string[];
  reason?: string;
}

export interface BatchMembershipPreview {
  previewHash: string;
  targetGroup: { id: string; version: number; name?: string };
  items: BatchMembershipPreviewItem[];
  summary: {
    selected?: number;
    requested?: number;
    actionable?: number;
    requiresApproval?: number;
    requiringApproval?: number;
    alreadyMembers?: number;
    conflicts?: number;
    [key: string]: number | undefined;
  };
  requiresApproval: boolean;
  canConfirm: boolean;
}

export interface BatchMembershipConfirmation {
  status: 'completed';
  targetGroupId: string;
  membershipIds: string[];
  closedMembershipIds: string[];
  transferIds: string[];
  targetVersion: number;
  correlationId: string;
}

export interface AcademicTransferRequest {
  id: string;
  academicYearId: string;
  studentId: string;
  studentName?: string;
  targetGroupName?: string;
  targetCourseName?: string;
  targetSubjectAssignmentId: string;
  sourceSubjectAssignmentIds?: string[];
  sourceGroups?: Array<{
    id: string;
    name: string;
    subjectName?: string;
    courseName?: string;
    teacherName?: string;
  }>;
  subjectName?: string;
  effectiveFrom: string;
  status: string;
  version: number;
  reason?: string;
  decisionReason?: string;
  requestedByUserId: string;
  requestedByName?: string;
  decidedByUserId?: string;
  decidedByName?: string;
  decidedAt?: string;
  createdAt?: string;
  sourceDecisions?: Array<{
    id: string;
    sourceSubjectAssignmentId: string;
    sourceGroupName?: string;
    subjectName?: string;
    courseName?: string;
    teacherName?: string;
    requestedApproverUserId: string;
    cause: 'same_subject' | 'schedule_conflict' | 'both';
    status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'stale';
    decisionReason?: string;
    decidedByUserId?: string;
    version: number;
    decidedAt?: string;
  }>;
}

export interface SessionDraft {
  subjectAssignmentId: string;
  academicYearId: string;
  classroomId: string;
  /** Exact interval is canonical. A slot is only an optional legacy anchor. */
  timeSlotId?: string;
  startTime: string;
  endTime: string;
  dayOfWeek: number;
  startDate: string;
  endDate: string;
  recurrenceType: 'weekly' | 'alternating' | 'fortnightly' | 'one_off';
  weekParity?: 'A' | 'B';
  recurrenceAnchorDate?: string;
  occurrenceDate?: string;
  timezone?: string;
}

export interface SessionImpact {
  previewHash: string;
  groupVersion: number;
  conflicts: StudentPoolConflict[];
  blockingCount: number;
  authorizedCount: number;
  affected: { students: number; teachers: number; classrooms: number };
}

export interface SessionArchiveImpact {
  previewHash: string;
  sessionId?: string;
  expectedVersion: number;
  effectiveDate: string;
  affected?: {
    occurrences?: number;
    groups?: number;
    students: number;
    teachers: number;
    classrooms: number;
    families?: number;
    recipientUsers?: number;
    groupIds?: string[];
    classroomIds?: string[];
  };
  warnings?: string[];
}

export interface PrimaryTeacherImpact {
  groupId: string;
  expectedVersion: number;
  effectiveFrom: string;
  current: {
    teacherId: string;
    teachingAssignmentId?: string | null;
    teacherLinkId?: string | null;
    effectiveFrom?: string | null;
  };
  target: {
    teacherId: string;
    teachingAssignmentId: string;
    validFrom: string;
    validTo: string;
  };
  conflicts: StudentPoolConflict[];
  blockingCount: number;
  authorizedCount: number;
  affected: {
    groups: number;
    sessions: number;
    students: number;
    families: number;
    recipientUsers: number;
  };
  warnings: Array<{ code: string; message: string }>;
  previewHash: string;
}

export interface PrimaryTeacherReplacementResult {
  groupId: string;
  teacherId: string;
  teachingAssignmentId: string;
  previousPrimaryTeacherLink?: GroupTeacherLink | null;
  primaryTeacherLink: GroupTeacherLink;
  organizationVersion: number;
  effectiveFrom: string;
  correlationId: string;
}

export interface AcademicAuditItem {
  id: string;
  sequence: number;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId?: string | null;
  actorDisplayName?: string | null;
  actorRole?: string | null;
  academicYearId?: string | null;
  subjectAssignmentId?: string | null;
  studentId?: string | null;
  reason: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  correlationId?: string | null;
  result?: string | null;
  origin?: string | null;
  effectiveAt?: string | null;
  createdAt: string;
}

export interface AcademicAuditQuery {
  academicYearId: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  actorUserId?: string;
  subjectAssignmentId?: string;
  studentId?: string;
  correlationId?: string;
  result?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface AcademicAuditPage {
  items: AcademicAuditItem[];
  total: number;
  limit: number;
  offset: number;
}

export type AcademicCalendarType =
  | 'holiday'
  | 'exam_day'
  | 'special_event'
  | 'no_classes'
  | 'teacher_meeting'
  | 'parent_meeting';

export interface AcademicCalendarItem {
  id: string;
  academicYearId: string;
  date: string;
  type: AcademicCalendarType;
  name: string;
  description?: string | null;
  affectsClasses: boolean;
  version: number;
  isActive: boolean;
}

export type AcademicMutationProblemKind =
  | 'version_conflict'
  | 'stale_session_preview'
  | 'stale_session_archive_preview'
  | 'stale_batch_preview'
  | 'stale_primary_teacher_preview'
  | 'batch_not_actionable'
  | 'batch_requires_approval'
  | 'idempotency_in_progress'
  | 'conflict'
  | 'unknown';

export interface AcademicMutationProblem {
  kind: AcademicMutationProblemKind;
  code?: string;
  message: string;
  currentVersion?: number;
  preview?: unknown;
}

export function academicMutationProblem(error: any): AcademicMutationProblem {
  const data = error?.response?.data || {};
  const messageValue = data.message;
  const message = Array.isArray(messageValue)
    ? messageValue.join('. ')
    : messageValue || error?.message || 'No se pudo completar la operación';
  if (data.code === 'VERSION_CONFLICT') {
    return {
      kind: 'version_conflict',
      code: data.code,
      message,
      currentVersion: Number.isFinite(Number(data.currentVersion))
        ? Number(data.currentVersion)
        : undefined,
    };
  }
  if (data.code === 'STALE_SESSION_PREVIEW') {
    return {
      kind: 'stale_session_preview',
      code: data.code,
      message,
      preview: data.preview,
    };
  }
  if (data.code === 'STALE_SESSION_ARCHIVE_PREVIEW') {
    return {
      kind: 'stale_session_archive_preview',
      code: data.code,
      message,
      preview: data.preview,
    };
  }
  if (data.code === 'STALE_BATCH_PREVIEW') {
    return {
      kind: 'stale_batch_preview',
      code: data.code,
      message,
      preview: data.preview,
    };
  }
  if (data.code === 'STALE_PRIMARY_TEACHER_PREVIEW') {
    return {
      kind: 'stale_primary_teacher_preview',
      code: data.code,
      message,
      preview: data.preview,
    };
  }
  if (
    data.code === 'BATCH_NOT_ACTIONABLE' ||
    data.code === 'BATCH_SOURCE_MEMBERSHIP_CHANGED'
  ) {
    return {
      kind: 'batch_not_actionable',
      code: data.code,
      message,
      preview: { studentIds: data.studentIds },
    };
  }
  if (data.code === 'BATCH_REQUIRES_APPROVAL') {
    return {
      kind: 'batch_requires_approval',
      code: data.code,
      message,
      preview: { studentIds: data.studentIds },
    };
  }
  if (/continúa procesándose/i.test(message)) {
    return { kind: 'idempotency_in_progress', message };
  }
  if (error?.response?.status === 409) {
    return {
      kind: 'conflict',
      code: data.code,
      message,
      preview: data.preview || data.conflicts,
    };
  }
  return { kind: 'unknown', code: data.code, message };
}

const unwrapItems = <T>(data: unknown): T[] => {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object' && Array.isArray((data as any).items))
    return (data as any).items;
  return [];
};

const ACADEMIC_LIST_PAGE_SIZE = 100;
const MAX_ACADEMIC_LIST_PAGES = 1_000;

/**
 * Loads a complete academic collection while remaining compatible with the
 * legacy endpoints that returned a bare array. The administrative screens
 * must never silently omit records just because an endpoint is paginated.
 */
const fetchAllPaginated = async <T>(
  url: string,
  params: Record<string, unknown>
): Promise<T[]> => {
  const allItems: T[] = [];
  let offset = 0;

  for (let page = 0; page < MAX_ACADEMIC_LIST_PAGES; page += 1) {
    const response = await apiClient.get(url, {
      params: { ...params, limit: ACADEMIC_LIST_PAGE_SIZE, offset },
    });
    const pageItems = unwrapItems<T>(response.data);
    allItems.push(...pageItems);

    if (Array.isArray(response.data)) return allItems;

    const rawTotal =
      response.data && typeof response.data === 'object'
        ? (response.data as { total?: unknown }).total
        : undefined;
    const total = Number(rawTotal);
    const hasTotal =
      rawTotal !== undefined &&
      rawTotal !== null &&
      rawTotal !== '' &&
      Number.isFinite(total) &&
      total >= 0;

    if ((hasTotal && allItems.length >= total) || pageItems.length === 0) {
      return allItems;
    }
    if (!hasTotal && pageItems.length < ACADEMIC_LIST_PAGE_SIZE) {
      return allItems;
    }

    offset += pageItems.length;
  }

  throw new Error(
    'No se pudo completar la carga paginada de la organización académica.'
  );
};

export const academicOrganizationService = {
  async summary(academicYearId: string): Promise<AcademicSummary> {
    const response = await apiClient.get('/academic-organization/summary', {
      params: { academicYearId },
    });
    return response.data;
  },

  async membershipMigrationIssues(
    academicYearId: string,
    status: MembershipMigrationIssueStatus = 'open'
  ): Promise<MembershipMigrationIssue[]> {
    return fetchAllPaginated<MembershipMigrationIssue>(
      '/academic-organization/membership-migration-issues',
      { academicYearId, status }
    );
  },

  async membershipMigrationIssue(
    issueId: string
  ): Promise<MembershipMigrationIssue> {
    const response = await apiClient.get(
      `/academic-organization/membership-migration-issues/${issueId}`
    );
    return response.data;
  },

  async previewMembershipMigrationResolution(
    issueId: string,
    payload: MembershipMigrationResolutionPayload
  ): Promise<MembershipMigrationResolutionPreview> {
    const response = await apiClient.post(
      `/academic-organization/membership-migration-issues/${issueId}/preview`,
      payload
    );
    return response.data;
  },

  async resolveMembershipMigrationIssue(
    issueId: string,
    payload: MembershipMigrationResolutionPayload & { previewHash: string },
    idempotencyKey: string
  ): Promise<{
    status: 'resolved' | 'ignored_with_reason';
    issueIds: string[];
    membershipIds?: string[];
    targetSubjectAssignmentId?: string;
    reconstructed?: boolean;
    correlationId: string;
  }> {
    const response = await apiClient.post(
      `/academic-organization/membership-migration-issues/${issueId}/resolve`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async teachingAssignments(
    academicYearId: string
  ): Promise<TeachingAssignment[]> {
    return fetchAllPaginated<TeachingAssignment>(
      '/academic-organization/teaching-assignments',
      { academicYearId }
    );
  },

  async createTeachingAssignment(
    payload: Record<string, unknown>,
    idempotencyKey: string
  ): Promise<TeachingAssignment> {
    const response = await apiClient.post(
      '/academic-organization/teaching-assignments',
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async createClassFromTimetable(
    payload: CreateAcademicClassInput,
    idempotencyKey: string
  ): Promise<AcademicClassCreationResult> {
    const response = await apiClient.post(
      '/academic-organization/classes',
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async groups(
    academicYearId: string,
    status?: string
  ): Promise<TeachingGroupListItem[]> {
    return fetchAllPaginated<TeachingGroupListItem>(
      '/academic-organization/groups',
      { academicYearId, ...(status ? { status } : {}) }
    );
  },

  async createGroup(
    payload: Record<string, unknown>,
    idempotencyKey: string
  ): Promise<TeachingGroupListItem> {
    const response = await apiClient.post(
      '/academic-organization/groups',
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async updateTeachingAssignment(
    assignmentId: string,
    payload: Record<string, unknown> & {
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<TeachingAssignment> {
    const response = await apiClient.patch(
      `/academic-organization/teaching-assignments/${assignmentId}`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async transitionTeachingAssignment(
    assignmentId: string,
    action: 'activate' | 'suspend' | 'archive',
    payload: { expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<TeachingAssignment> {
    const response = await apiClient.post(
      `/academic-organization/teaching-assignments/${assignmentId}/${action}`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async deleteTeachingAssignment(
    assignmentId: string,
    payload: { expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<{
    id: string;
    status: 'deleted';
    version: number;
    correlationId?: string;
  }> {
    const response = await apiClient.delete(
      `/academic-organization/teaching-assignments/${assignmentId}`,
      { data: payload, headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async updateGroup(
    groupId: string,
    payload: Record<string, unknown> & {
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<TeachingGroupListItem> {
    const response = await apiClient.patch(
      `/academic-organization/groups/${groupId}`,
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async transitionGroup(
    groupId: string,
    action: 'activate' | 'finalize' | 'archive',
    payload: { expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<TeachingGroupListItem> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/${action}`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async groupContext(
    groupId: string,
    studentId?: string
  ): Promise<GroupContext> {
    const response = await apiClient.get(
      `/academic-organization/groups/${groupId}/context`,
      { params: { studentId } }
    );
    return response.data;
  },

  async studentPool(
    groupId: string,
    params: Record<string, unknown> = {}
  ): Promise<{ items: StudentPoolItem[]; total: number }> {
    const response = await apiClient.get(
      `/academic-organization/groups/${groupId}/student-pool`,
      { params }
    );
    const items = unwrapItems<StudentPoolItem>(response.data);
    const rawTotal = response.data?.total;
    const parsedTotal =
      typeof rawTotal === 'number' ||
      (typeof rawTotal === 'string' && rawTotal.trim() !== '')
        ? Number(rawTotal)
        : Number.NaN;
    return {
      items,
      total: Number.isFinite(parsedTotal) ? parsedTotal : items.length,
    };
  },

  async previewMembership(
    groupId: string,
    studentId: string,
    effectiveFrom: string
  ): Promise<MembershipPreview> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/memberships/preview`,
      { studentId, effectiveFrom }
    );
    return response.data;
  },

  async confirmMembership(
    groupId: string,
    payload: Record<string, unknown>,
    idempotencyKey: string
  ): Promise<MembershipConfirmation> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/memberships/confirm`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async previewBatchMembership(
    groupId: string,
    studentIds: string[],
    effectiveFrom: string
  ): Promise<BatchMembershipPreview> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/memberships/batch-preview`,
      { studentIds, effectiveFrom }
    );
    return response.data;
  },

  async confirmBatchMembership(
    groupId: string,
    payload: {
      studentIds: string[];
      effectiveFrom: string;
      expectedTargetVersion: number;
      previewHash: string;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<BatchMembershipConfirmation> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/memberships/batch-confirm`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async sessions(
    academicYearId: string,
    subjectAssignmentId?: string
  ): Promise<AcademicSession[]> {
    const response = await apiClient.get('/academic-organization/sessions', {
      params: { academicYearId, subjectAssignmentId },
    });
    // Numeric PostgreSQL enum labels arrive as strings in raw-query payloads.
    // Keep the browser contract stable so the weekly board can compare each
    // session with its numeric weekday column without silently hiding it.
    return unwrapItems<AcademicSession>(response.data).map(session => ({
      ...session,
      dayOfWeek: Number(session.dayOfWeek),
    }));
  },

  async sessionImpact(payload: SessionDraft): Promise<SessionImpact> {
    const response = await apiClient.post(
      '/academic-organization/sessions/impact',
      payload
    );
    return response.data;
  },

  async sessionUpdateImpact(
    sessionId: string,
    payload: SessionDraft
  ): Promise<SessionImpact> {
    const response = await apiClient.post(
      `/academic-organization/sessions/${sessionId}/impact`,
      payload
    );
    return response.data;
  },

  async createSession(
    payload: SessionDraft & {
      expectedGroupVersion: number;
      reason: string;
      previewHash: string;
    },
    idempotencyKey: string
  ): Promise<any> {
    const response = await apiClient.post(
      '/academic-organization/sessions',
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async updateSession(
    sessionId: string,
    payload: SessionDraft & {
      expectedVersion: number;
      previewHash: string;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicSession> {
    const response = await apiClient.patch(
      `/academic-organization/sessions/${sessionId}`,
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async sessionArchiveImpact(
    sessionId: string,
    effectiveDate: string
  ): Promise<SessionArchiveImpact> {
    const response = await apiClient.post(
      `/academic-organization/sessions/${sessionId}/archive-impact`,
      { effectiveDate }
    );
    return response.data;
  },

  async archiveSession(
    sessionId: string,
    payload: {
      effectiveDate: string;
      expectedVersion: number;
      previewHash: string;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicSession> {
    const response = await apiClient.post(
      `/academic-organization/sessions/${sessionId}/archive`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async closeMembership(
    groupId: string,
    membershipId: string,
    payload: Record<string, unknown> & {
      effectiveTo: string;
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicMutationResult<GroupMembership>> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/memberships/${membershipId}/close`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async addGroupTeacher(
    groupId: string,
    payload: Record<string, unknown> & {
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicMutationResult<GroupTeacherLink>> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/teachers`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async updateGroupTeacher(
    groupId: string,
    teacherLinkId: string,
    payload: Record<string, unknown> & {
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicMutationResult<GroupTeacherLink>> {
    const response = await apiClient.patch(
      `/academic-organization/groups/${groupId}/teachers/${teacherLinkId}`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async endGroupTeacher(
    groupId: string,
    teacherLinkId: string,
    payload: Record<string, unknown> & {
      effectiveTo: string;
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicMutationResult<GroupTeacherLink>> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/teachers/${teacherLinkId}/end`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async primaryTeacherImpact(
    groupId: string,
    targetTeachingAssignmentId: string,
    effectiveFrom: string
  ): Promise<PrimaryTeacherImpact> {
    const response = await apiClient.post(
      `/academic-organization/groups/${groupId}/primary-teacher-impact`,
      { targetTeachingAssignmentId, effectiveFrom }
    );
    return response.data;
  },

  async replacePrimaryTeacher(
    groupId: string,
    payload: {
      targetTeachingAssignmentId: string;
      effectiveFrom: string;
      expectedVersion: number;
      previewHash: string;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<PrimaryTeacherReplacementResult> {
    const response = await apiClient.patch(
      `/academic-organization/groups/${groupId}/primary-teacher`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async audit(params: AcademicAuditQuery): Promise<AcademicAuditPage> {
    const response = await apiClient.get('/academic-organization/audit', {
      params,
    });
    const items = unwrapItems<AcademicAuditItem>(response.data);
    return {
      items,
      total: Number.isFinite(Number(response.data?.total))
        ? Number(response.data.total)
        : items.length,
      limit: Number.isFinite(Number(response.data?.limit))
        ? Number(response.data.limit)
        : params.limit || 25,
      offset: Number.isFinite(Number(response.data?.offset))
        ? Number(response.data.offset)
        : params.offset || 0,
    };
  },

  async calendar(academicYearId: string): Promise<AcademicCalendarItem[]> {
    const response = await apiClient.get('/academic-organization/calendar', {
      params: { academicYearId },
    });
    return unwrapItems<AcademicCalendarItem>(response.data);
  },

  async createCalendarItem(
    payload: {
      academicYearId: string;
      date: string;
      type: AcademicCalendarType;
      name: string;
      description?: string;
      affectsClasses: boolean;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicCalendarItem> {
    const response = await apiClient.post(
      '/academic-organization/calendar',
      payload,
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    );
    return response.data;
  },

  async updateCalendarItem(
    calendarItemId: string,
    payload: {
      date?: string;
      type?: AcademicCalendarType;
      name?: string;
      description?: string;
      affectsClasses?: boolean;
      expectedVersion: number;
      reason: string;
    },
    idempotencyKey: string
  ): Promise<AcademicCalendarItem> {
    const response = await apiClient.patch(
      `/academic-organization/calendar/${calendarItemId}`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async archiveCalendarItem(
    calendarItemId: string,
    payload: { expectedVersion: number; reason: string },
    idempotencyKey: string
  ): Promise<AcademicCalendarItem> {
    const response = await apiClient.post(
      `/academic-organization/calendar/${calendarItemId}/archive`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },

  async transferRequests(
    academicYearId: string,
    status?: string
  ): Promise<AcademicTransferRequest[]> {
    const requests = await fetchAllPaginated<AcademicTransferRequest>(
      '/academic-organization/transfer-requests',
      { academicYearId, ...(status ? { status } : {}) }
    );
    return requests.filter(
      request => request.academicYearId === academicYearId
    );
  },

  async resolveTransfer(
    requestId: string,
    decision: 'approve' | 'reject',
    expectedVersion: number,
    reason: string,
    idempotencyKey: string
  ): Promise<any> {
    const response = await apiClient.post(
      `/academic-organization/transfer-requests/${requestId}/${decision}`,
      { expectedVersion, reason },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return response.data;
  },
};

export default academicOrganizationService;
