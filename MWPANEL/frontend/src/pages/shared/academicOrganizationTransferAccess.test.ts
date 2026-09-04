import { describe, expect, it } from 'vitest';
import type { AcademicTransferRequest } from '@/services/academicOrganizationService';
import {
  canResolveAcademicTransferRequest,
  canViewAcademicTransferRequests,
} from './academicOrganizationTransferAccess';

const request = (overrides: Partial<AcademicTransferRequest> = {}) =>
  ({
    id: 'request-1',
    academicYearId: 'year-1',
    studentId: 'student-1',
    targetSubjectAssignmentId: 'target-1',
    effectiveFrom: '2026-09-07',
    status: 'pending',
    version: 1,
    requestedByUserId: 'target-teacher',
    sourceDecisions: [
      {
        id: 'decision-1',
        sourceSubjectAssignmentId: 'source-1',
        requestedApproverUserId: 'source-teacher',
        cause: 'same_subject',
        status: 'pending',
        version: 1,
      },
    ],
    ...overrides,
  }) as AcademicTransferRequest;

describe('academic transfer request presentation access', () => {
  it('shows requests only to administration and teachers', () => {
    expect(
      canViewAcademicTransferRequests({ id: 'admin', role: 'admin' })
    ).toBe(true);
    expect(
      canViewAcademicTransferRequests({ id: 'teacher', role: 'teacher' })
    ).toBe(true);
    expect(
      canViewAcademicTransferRequests({ id: 'student', role: 'student' })
    ).toBe(false);
    expect(
      canViewAcademicTransferRequests({ id: 'family', role: 'family' })
    ).toBe(false);
  });

  it('allows the assigned source teacher but never the requester', () => {
    expect(
      canResolveAcademicTransferRequest(request(), {
        id: 'source-teacher',
        role: 'teacher',
      })
    ).toBe(true);
    expect(
      canResolveAcademicTransferRequest(request(), {
        id: 'target-teacher',
        role: 'teacher',
      })
    ).toBe(false);
  });

  it('keeps unrelated teachers in read-only mode', () => {
    expect(
      canResolveAcademicTransferRequest(request(), {
        id: 'other-teacher',
        role: 'teacher',
      })
    ).toBe(false);
  });

  it('allows administration to resolve any pending request only', () => {
    expect(
      canResolveAcademicTransferRequest(request(), {
        id: 'admin',
        role: 'admin',
      })
    ).toBe(true);
    expect(
      canResolveAcademicTransferRequest(request({ status: 'completed' }), {
        id: 'admin',
        role: 'admin',
      })
    ).toBe(false);
  });
});
