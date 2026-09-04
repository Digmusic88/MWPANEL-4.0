import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiClientMock } = vi.hoisted(() => ({
  apiClientMock: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../apiClient', () => ({ default: apiClientMock }));

import { academicOrganizationService } from '../academicOrganizationService';

describe('academicOrganizationService mutation contracts', () => {
  beforeEach(() => {
    apiClientMock.get.mockReset();
    apiClientMock.post.mockReset();
    apiClientMock.patch.mockReset();
    apiClientMock.delete.mockReset();
  });

  it('sends transfer concurrency and idempotency guards', async () => {
    apiClientMock.post.mockResolvedValue({ data: { status: 'completed' } });

    await academicOrganizationService.resolveTransfer(
      'request-1',
      'approve',
      7,
      'Transferencia revisada y autorizada',
      'idem-transfer-1'
    );

    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/transfer-requests/request-1/approve',
      { expectedVersion: 7, reason: 'Transferencia revisada y autorizada' },
      { headers: { 'Idempotency-Key': 'idem-transfer-1' } }
    );
  });

  it('adds an idempotency key to assignment and group creation', async () => {
    apiClientMock.post.mockResolvedValue({ data: { id: 'created' } });

    await academicOrganizationService.createTeachingAssignment(
      { academicYearId: 'year-1' },
      'idem-assignment'
    );
    await academicOrganizationService.createGroup(
      { teachingAssignmentId: 'assignment-1' },
      'idem-group'
    );

    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/teaching-assignments',
      { academicYearId: 'year-1' },
      { headers: { 'Idempotency-Key': 'idem-assignment' } }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/groups',
      { teachingAssignmentId: 'assignment-1' },
      { headers: { 'Idempotency-Key': 'idem-group' } }
    );
  });

  it('filters migration issues by academic year and resolves only a checked preview', async () => {
    apiClientMock.get.mockResolvedValue({
      data: { items: [], total: 0, limit: 100, offset: 0 },
    });
    apiClientMock.post.mockResolvedValue({
      data: { status: 'resolved', issueIds: ['issue-1'] },
    });

    await academicOrganizationService.membershipMigrationIssues(
      'year-2025',
      'open'
    );
    await academicOrganizationService.resolveMembershipMigrationIssue(
      'issue-1',
      {
        action: 'reconstruct_missing_group',
        effectiveFrom: '2025-07-01',
        reason: 'Regularización histórica autorizada',
        previewHash: 'a'.repeat(64),
      },
      'migration-idempotency-key'
    );

    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/membership-migration-issues',
      {
        params: {
          academicYearId: 'year-2025',
          status: 'open',
          limit: 100,
          offset: 0,
        },
      }
    );
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/membership-migration-issues/issue-1/resolve',
      expect.objectContaining({ previewHash: 'a'.repeat(64) }),
      { headers: { 'Idempotency-Key': 'migration-idempotency-key' } }
    );
  });

  it('creates a class from the timetable with the intact payload and idempotency key', async () => {
    apiClientMock.post.mockResolvedValue({
      data: { correlationId: 'class-1' },
    });
    const payload = {
      academicYearId: 'year-1',
      subjectId: 'subject-1',
      teacherId: 'teacher-1',
      baseClassGroupIds: ['base-group-1'],
      groupName: 'Matemáticas · 5.º A',
      sessions: [
        {
          classroomId: 'room-1',
          dayOfWeek: 2,
          startTime: '08:05',
          endTime: '08:45',
        },
        {
          classroomId: 'room-2',
          dayOfWeek: 4,
          startTime: '10:00',
          endTime: '10:45',
        },
      ],
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      recurrenceType: 'weekly' as const,
      timezone: 'Europe/Madrid' as const,
      reason: 'Alta ordinaria desde el horario semanal',
    };

    await academicOrganizationService.createClassFromTimetable(
      payload,
      'idem-class-1'
    );

    expect(apiClientMock.post).toHaveBeenCalledOnce();
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/classes',
      payload,
      { headers: { 'Idempotency-Key': 'idem-class-1' } }
    );
    expect(apiClientMock.post.mock.calls[0][1]).toBe(payload);
  });

  it('deletes an unused teaching assignment with version and idempotency guards', async () => {
    apiClientMock.delete.mockResolvedValue({
      data: { id: 'assignment-1', status: 'deleted', version: 3 },
    });

    await academicOrganizationService.deleteTeachingAssignment(
      'assignment-1',
      { expectedVersion: 2, reason: 'Asignación creada por error y sin uso' },
      'idem-assignment-delete'
    );

    expect(apiClientMock.delete).toHaveBeenCalledWith(
      '/academic-organization/teaching-assignments/assignment-1',
      {
        data: {
          expectedVersion: 2,
          reason: 'Asignación creada por error y sin uso',
        },
        headers: { 'Idempotency-Key': 'idem-assignment-delete' },
      }
    );
  });

  it('keeps the transfer history for the selected academic year', async () => {
    apiClientMock.get.mockResolvedValue({
      data: {
        items: [
          { id: 'wanted', academicYearId: 'year-1', status: 'pending' },
          { id: 'other-year', academicYearId: 'year-2', status: 'pending' },
          { id: 'resolved', academicYearId: 'year-1', status: 'completed' },
        ],
      },
    });

    await expect(
      academicOrganizationService.transferRequests('year-1')
    ).resolves.toEqual([
      expect.objectContaining({ id: 'wanted' }),
      expect.objectContaining({ id: 'resolved' }),
    ]);
    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/transfer-requests',
      { params: { academicYearId: 'year-1', limit: 100, offset: 0 } }
    );
  });

  it('can request only one transfer status when a caller needs it', async () => {
    apiClientMock.get.mockResolvedValue({ data: { items: [] } });

    await academicOrganizationService.transferRequests('year-1', 'pending');

    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/transfer-requests',
      {
        params: {
          academicYearId: 'year-1',
          status: 'pending',
          limit: 100,
          offset: 0,
        },
      }
    );
  });

  it('loads every page of teaching assignments instead of truncating at the server default', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: `assignment-${index + 1}`,
    }));
    const secondPage = Array.from({ length: 3 }, (_, index) => ({
      id: `assignment-${index + 101}`,
    }));
    apiClientMock.get
      .mockResolvedValueOnce({ data: { items: firstPage, total: 103 } })
      .mockResolvedValueOnce({ data: { items: secondPage, total: 103 } });

    await expect(
      academicOrganizationService.teachingAssignments('year-1')
    ).resolves.toHaveLength(103);
    expect(apiClientMock.get).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/teaching-assignments',
      { params: { academicYearId: 'year-1', limit: 100, offset: 0 } }
    );
    expect(apiClientMock.get).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/teaching-assignments',
      { params: { academicYearId: 'year-1', limit: 100, offset: 100 } }
    );
  });

  it('loads every page of teaching groups and preserves the requested status', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: `group-${index + 1}`,
    }));
    apiClientMock.get
      .mockResolvedValueOnce({ data: { items: firstPage, total: '101' } })
      .mockResolvedValueOnce({
        data: { items: [{ id: 'group-101' }], total: '101' },
      });

    await expect(
      academicOrganizationService.groups('year-1', 'active')
    ).resolves.toHaveLength(101);
    expect(apiClientMock.get).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/groups',
      {
        params: {
          academicYearId: 'year-1',
          status: 'active',
          limit: 100,
          offset: 0,
        },
      }
    );
    expect(apiClientMock.get).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/groups',
      {
        params: {
          academicYearId: 'year-1',
          status: 'active',
          limit: 100,
          offset: 100,
        },
      }
    );
  });

  it('normalizes raw PostgreSQL weekday enum labels before drawing the schedule', async () => {
    apiClientMock.get.mockResolvedValue({
      data: {
        items: [
          {
            id: 'session-1',
            subjectAssignmentId: 'group-1',
            dayOfWeek: '3',
            startTime: '09:00:00',
            endTime: '09:50:00',
          },
        ],
      },
    });

    await expect(
      academicOrganizationService.sessions('year-1')
    ).resolves.toEqual([
      expect.objectContaining({ id: 'session-1', dayOfWeek: 3 }),
    ]);
    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/sessions',
      { params: { academicYearId: 'year-1', subjectAssignmentId: undefined } }
    );
  });

  it('loads every transfer-request page before applying the academic-year guard', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: `transfer-${index + 1}`,
      academicYearId: 'year-1',
    }));
    apiClientMock.get
      .mockResolvedValueOnce({ data: { items: firstPage, total: 102 } })
      .mockResolvedValueOnce({
        data: {
          items: [
            { id: 'transfer-101', academicYearId: 'year-1' },
            { id: 'other-year', academicYearId: 'year-2' },
          ],
          total: 102,
        },
      });

    const requests = await academicOrganizationService.transferRequests(
      'year-1',
      'pending'
    );

    expect(requests).toHaveLength(101);
    expect(apiClientMock.get).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/transfer-requests',
      {
        params: {
          academicYearId: 'year-1',
          status: 'pending',
          limit: 100,
          offset: 100,
        },
      }
    );
  });

  it('sends expectedVersion and idempotency for assignment and group lifecycle', async () => {
    apiClientMock.patch.mockResolvedValue({ data: { version: 3 } });
    apiClientMock.post.mockResolvedValue({ data: { version: 4 } });

    await academicOrganizationService.updateTeachingAssignment(
      'assignment-1',
      {
        expectedVersion: 2,
        reason: 'Ajuste administrativo de vigencia',
        validTo: '2027-06-30',
      },
      'idem-assignment-update'
    );
    await academicOrganizationService.transitionTeachingAssignment(
      'assignment-1',
      'suspend',
      {
        expectedVersion: 3,
        reason: 'Suspensión temporal acordada por dirección',
      },
      'idem-assignment-suspend'
    );
    await academicOrganizationService.updateGroup(
      'group-1',
      {
        expectedVersion: 5,
        reason: 'Corrección del nombre del grupo',
        name: 'Grupo B',
      },
      'idem-group-update'
    );
    await academicOrganizationService.transitionGroup(
      'group-1',
      'finalize',
      { expectedVersion: 6, reason: 'Actividad lectiva del grupo finalizada' },
      'idem-group-finalize'
    );

    expect(apiClientMock.patch).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/teaching-assignments/assignment-1',
      expect.objectContaining({ expectedVersion: 2 }),
      { headers: { 'Idempotency-Key': 'idem-assignment-update' } }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/teaching-assignments/assignment-1/suspend',
      expect.objectContaining({ expectedVersion: 3 }),
      { headers: { 'Idempotency-Key': 'idem-assignment-suspend' } }
    );
    expect(apiClientMock.patch).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/groups/group-1',
      expect.objectContaining({ expectedVersion: 5 }),
      { headers: { 'Idempotency-Key': 'idem-group-update' } }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/groups/group-1/finalize',
      expect.objectContaining({ expectedVersion: 6 }),
      { headers: { 'Idempotency-Key': 'idem-group-finalize' } }
    );
  });

  it('updates and archives sessions only after an impact preview', async () => {
    apiClientMock.patch.mockResolvedValue({
      data: { id: 'session-1', version: 4 },
    });
    apiClientMock.post
      .mockResolvedValueOnce({
        data: {
          previewHash: 'impact-hash',
          groupVersion: 3,
          blockingCount: 0,
        },
      })
      .mockResolvedValueOnce({
        data: {
          previewHash: 'archive-hash',
          expectedVersion: 4,
          affected: {
            occurrences: 9,
            students: 12,
            teachers: 2,
            classrooms: 1,
          },
        },
      })
      .mockResolvedValueOnce({
        data: { id: 'session-1', status: 'archived', version: 5 },
      });
    const draft = {
      subjectAssignmentId: 'group-2',
      academicYearId: 'year-1',
      classroomId: 'room-1',
      timeSlotId: 'slot-1',
      startTime: '08:05',
      endTime: '08:45',
      dayOfWeek: 2,
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      recurrenceType: 'weekly' as const,
    };

    await academicOrganizationService.sessionUpdateImpact('session-1', draft);
    await academicOrganizationService.updateSession(
      'session-1',
      {
        ...draft,
        expectedVersion: 3,
        previewHash: 'impact-hash',
        reason: 'Traslado de aula revisado con el equipo',
      },
      'idem-session-update'
    );
    await academicOrganizationService.sessionArchiveImpact(
      'session-1',
      '2027-01-31'
    );
    await academicOrganizationService.archiveSession(
      'session-1',
      {
        effectiveDate: '2027-01-31',
        expectedVersion: 4,
        previewHash: 'archive-hash',
        reason: 'La sesión deja de impartirse desde febrero',
      },
      'idem-session-archive'
    );

    expect(apiClientMock.patch).toHaveBeenCalledWith(
      '/academic-organization/sessions/session-1',
      expect.objectContaining({
        expectedVersion: 3,
        previewHash: 'impact-hash',
        startTime: '08:05',
        endTime: '08:45',
      }),
      { headers: { 'Idempotency-Key': 'idem-session-update' } }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/sessions/session-1/impact',
      draft
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/sessions/session-1/archive-impact',
      { effectiveDate: '2027-01-31' }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      3,
      '/academic-organization/sessions/session-1/archive',
      expect.objectContaining({
        expectedVersion: 4,
        previewHash: 'archive-hash',
      }),
      { headers: { 'Idempotency-Key': 'idem-session-archive' } }
    );
  });

  it('closes memberships and secondary teachers without destructive delete operations', async () => {
    apiClientMock.post.mockResolvedValue({ data: { groupVersion: 8 } });
    apiClientMock.patch.mockResolvedValue({ data: { groupVersion: 9 } });

    await academicOrganizationService.closeMembership(
      'group-1',
      'membership-1',
      {
        effectiveTo: '2027-02-01',
        expectedVersion: 2,
        reason: 'Baja solicitada por la familia',
      },
      'idem-membership-close'
    );
    await academicOrganizationService.addGroupTeacher(
      'group-1',
      {
        teacherId: 'teacher-2',
        role: 'support',
        effectiveFrom: '2026-09-01',
        expectedVersion: 7,
        reason: 'Apoyo docente autorizado por dirección',
      },
      'idem-teacher-add'
    );
    await academicOrganizationService.updateGroupTeacher(
      'group-1',
      'teacher-link-1',
      {
        role: 'substitute',
        expectedVersion: 8,
        reason: 'Sustitución temporal comunicada al centro',
      },
      'idem-teacher-update'
    );
    await academicOrganizationService.endGroupTeacher(
      'group-1',
      'teacher-link-1',
      {
        effectiveTo: '2027-01-31',
        expectedVersion: 9,
        reason: 'Fin de la sustitución temporal',
      },
      'idem-teacher-end'
    );

    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/memberships/membership-1/close',
      expect.objectContaining({
        effectiveTo: '2027-02-01',
        expectedVersion: 2,
      }),
      { headers: { 'Idempotency-Key': 'idem-membership-close' } }
    );
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/teachers',
      expect.objectContaining({ expectedVersion: 7, role: 'support' }),
      { headers: { 'Idempotency-Key': 'idem-teacher-add' } }
    );
    expect(apiClientMock.patch).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/teachers/teacher-link-1',
      expect.objectContaining({ expectedVersion: 8 }),
      { headers: { 'Idempotency-Key': 'idem-teacher-update' } }
    );
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/teachers/teacher-link-1/end',
      expect.objectContaining({
        effectiveTo: '2027-01-31',
        expectedVersion: 9,
      }),
      { headers: { 'Idempotency-Key': 'idem-teacher-end' } }
    );
    expect(Object.keys(academicOrganizationService)).not.toEqual(
      expect.arrayContaining([
        'deleteMembership',
        'removeMembership',
        'deleteGroupTeacher',
        'removeGroupTeacher',
      ])
    );
  });

  it('previews and atomically replaces the primary teacher with version and idempotency guards', async () => {
    apiClientMock.post.mockResolvedValue({
      data: {
        previewHash: 'b'.repeat(64),
        expectedVersion: 8,
        blockingCount: 0,
      },
    });
    apiClientMock.patch.mockResolvedValue({
      data: {
        groupId: 'group-1',
        teachingAssignmentId: 'assignment-2',
        organizationVersion: 9,
      },
    });

    await academicOrganizationService.primaryTeacherImpact(
      'group-1',
      'assignment-2',
      '2027-02-01'
    );
    await academicOrganizationService.replacePrimaryTeacher(
      'group-1',
      {
        targetTeachingAssignmentId: 'assignment-2',
        effectiveFrom: '2027-02-01',
        expectedVersion: 8,
        previewHash: 'b'.repeat(64),
        reason: 'Reasignación docente acordada por dirección',
      },
      'idem-primary-teacher'
    );

    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/primary-teacher-impact',
      {
        targetTeachingAssignmentId: 'assignment-2',
        effectiveFrom: '2027-02-01',
      }
    );
    expect(apiClientMock.patch).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/primary-teacher',
      expect.objectContaining({
        targetTeachingAssignmentId: 'assignment-2',
        expectedVersion: 8,
        previewHash: 'b'.repeat(64),
      }),
      { headers: { 'Idempotency-Key': 'idem-primary-teacher' } }
    );
  });

  it('previews and confirms membership batches as one server-side operation', async () => {
    apiClientMock.post
      .mockResolvedValueOnce({
        data: { previewHash: 'hash', canConfirm: true, items: [] },
      })
      .mockResolvedValueOnce({
        data: { status: 'completed', membershipIds: ['membership-1'] },
      });

    await academicOrganizationService.previewBatchMembership(
      'group-1',
      ['student-1', 'student-2'],
      '2026-09-15'
    );
    await academicOrganizationService.confirmBatchMembership(
      'group-1',
      {
        studentIds: ['student-1', 'student-2'],
        effectiveFrom: '2026-09-15',
        expectedTargetVersion: 7,
        previewHash: 'hash',
        reason: 'Incorporación conjunta revisada por secretaría',
      },
      'idem-batch'
    );

    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      1,
      '/academic-organization/groups/group-1/memberships/batch-preview',
      { studentIds: ['student-1', 'student-2'], effectiveFrom: '2026-09-15' }
    );
    expect(apiClientMock.post).toHaveBeenNthCalledWith(
      2,
      '/academic-organization/groups/group-1/memberships/batch-confirm',
      expect.objectContaining({
        expectedTargetVersion: 7,
        previewHash: 'hash',
      }),
      { headers: { 'Idempotency-Key': 'idem-batch' } }
    );
  });

  it('preserves student-pool filters and reads a string total for server pagination', async () => {
    apiClientMock.get.mockResolvedValue({
      data: {
        items: [{ id: 'student-26', displayName: 'Alumno 26' }],
        total: '73',
        limit: 25,
        offset: 25,
      },
    });
    const params = {
      query: 'Alumno',
      educationalLevelId: 'level-primary',
      cycleId: 'cycle-third',
      courseId: 'course-fifth',
      classGroupId: 'class-5a',
      limit: 25,
      offset: 25,
    };

    await expect(
      academicOrganizationService.studentPool('group-1', params)
    ).resolves.toEqual({
      items: [{ id: 'student-26', displayName: 'Alumno 26' }],
      total: 73,
    });
    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/groups/group-1/student-pool',
      { params }
    );
  });

  it('falls back to the current student-pool page length when total is absent', async () => {
    apiClientMock.get.mockResolvedValue({
      data: {
        items: [
          { id: 'student-1', displayName: 'Alumno 1' },
          { id: 'student-2', displayName: 'Alumno 2' },
        ],
        total: null,
      },
    });

    await expect(
      academicOrganizationService.studentPool('group-1')
    ).resolves.toMatchObject({ total: 2 });
  });

  it('loads a filtered, paginated admin audit contract', async () => {
    apiClientMock.get.mockResolvedValue({
      data: { items: [{ id: 'audit-1' }], total: '42', limit: 20, offset: 20 },
    });

    await expect(
      academicOrganizationService.audit({
        academicYearId: 'year-1',
        entityType: 'schedule_session',
        action: 'archived',
        result: 'success',
        limit: 20,
        offset: 20,
      })
    ).resolves.toMatchObject({ total: 42, limit: 20, offset: 20 });
    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/audit',
      {
        params: {
          academicYearId: 'year-1',
          entityType: 'schedule_session',
          action: 'archived',
          result: 'success',
          limit: 20,
          offset: 20,
        },
      }
    );
  });

  it('reads and mutates only the canonical academic calendar endpoints', async () => {
    apiClientMock.get.mockResolvedValue({
      data: { items: [{ id: 'calendar-1' }], total: 1 },
    });
    apiClientMock.post.mockResolvedValue({
      data: { id: 'calendar-1', version: 2 },
    });
    apiClientMock.patch.mockResolvedValue({
      data: { id: 'calendar-1', version: 3 },
    });

    await academicOrganizationService.calendar('year-1');
    await academicOrganizationService.createCalendarItem(
      {
        academicYearId: 'year-1',
        date: '2026-12-24',
        type: 'holiday',
        name: 'Vacaciones de invierno',
        affectsClasses: true,
        reason: 'Calendario aprobado por el consejo escolar',
      },
      'idem-calendar-create'
    );
    await academicOrganizationService.updateCalendarItem(
      'calendar-1',
      {
        date: '2026-12-23',
        type: 'no_classes',
        name: 'Último día no lectivo',
        affectsClasses: true,
        expectedVersion: 2,
        reason: 'Corrección de la fecha publicada inicialmente',
      },
      'idem-calendar-update'
    );
    await academicOrganizationService.archiveCalendarItem(
      'calendar-1',
      {
        expectedVersion: 3,
        reason: 'La fecha se sustituye por la revisión aprobada',
      },
      'idem-calendar-archive'
    );

    expect(apiClientMock.get).toHaveBeenCalledWith(
      '/academic-organization/calendar',
      {
        params: { academicYearId: 'year-1' },
      }
    );
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/calendar',
      expect.objectContaining({ academicYearId: 'year-1', type: 'holiday' }),
      { headers: { 'Idempotency-Key': 'idem-calendar-create' } }
    );
    expect(apiClientMock.patch).toHaveBeenCalledWith(
      '/academic-organization/calendar/calendar-1',
      expect.objectContaining({ expectedVersion: 2, type: 'no_classes' }),
      { headers: { 'Idempotency-Key': 'idem-calendar-update' } }
    );
    expect(apiClientMock.post).toHaveBeenCalledWith(
      '/academic-organization/calendar/calendar-1/archive',
      expect.objectContaining({ expectedVersion: 3 }),
      { headers: { 'Idempotency-Key': 'idem-calendar-archive' } }
    );
    expect(
      [
        ...apiClientMock.get.mock.calls,
        ...apiClientMock.post.mock.calls,
        ...apiClientMock.patch.mock.calls,
      ]
        .flat(Infinity)
        .join(' ')
    ).not.toContain('calendar_events');
  });
});

describe('academicMutationProblem', () => {
  it('classifies actionable race and stale-preview responses', async () => {
    const { academicMutationProblem } =
      await import('../academicOrganizationService');

    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: {
            code: 'VERSION_CONFLICT',
            message: 'Cambió',
            currentVersion: 9,
          },
        },
      })
    ).toEqual(
      expect.objectContaining({ kind: 'version_conflict', currentVersion: 9 })
    );
    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: {
            code: 'STALE_SESSION_PREVIEW',
            message: 'Recalcula',
            preview: { previewHash: 'new' },
          },
        },
      })
    ).toEqual(
      expect.objectContaining({
        kind: 'stale_session_preview',
        preview: { previewHash: 'new' },
      })
    );
    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: {
            code: 'STALE_SESSION_ARCHIVE_PREVIEW',
            message: 'Recalcula archivo',
          },
        },
      })
    ).toEqual(
      expect.objectContaining({ kind: 'stale_session_archive_preview' })
    );
    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: { code: 'STALE_BATCH_PREVIEW', message: 'Recalcula lote' },
        },
      })
    ).toEqual(expect.objectContaining({ kind: 'stale_batch_preview' }));
    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: {
            code: 'STALE_PRIMARY_TEACHER_PREVIEW',
            message: 'Recalcula el cambio docente',
          },
        },
      })
    ).toEqual(
      expect.objectContaining({ kind: 'stale_primary_teacher_preview' })
    );
    expect(
      academicMutationProblem({
        response: {
          status: 409,
          data: {
            code: 'BATCH_REQUIRES_APPROVAL',
            message: 'Requiere aprobación',
            studentIds: ['student-2'],
          },
        },
      })
    ).toEqual(expect.objectContaining({ kind: 'batch_requires_approval' }));
  });
});
