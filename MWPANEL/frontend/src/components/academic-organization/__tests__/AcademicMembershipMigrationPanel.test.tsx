import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { serviceMock } = vi.hoisted(() => ({
  serviceMock: {
    membershipMigrationIssues: vi.fn(),
    membershipMigrationIssue: vi.fn(),
    previewMembershipMigrationResolution: vi.fn(),
    resolveMembershipMigrationIssue: vi.fn(),
  },
}));

vi.mock('@/services/academicOrganizationService', () => ({
  academicOrganizationService: serviceMock,
}));

import AcademicMembershipMigrationPanel from '../AcademicMembershipMigrationPanel';

const issue = (id: string, studentName: string, active = true) => ({
  id,
  sourceTable: 'student_subject_assignments',
  sourceRecordId: `source-${id}`,
  reason: 'no_matching_subject_assignment',
  status: 'open' as const,
  createdAt: '2026-09-01T10:00:00Z',
  sourceCreatedAt: '2025-09-01T10:00:00Z',
  weeklyHours: 1,
  student: { id: `student-${id}`, name: studentName, accountActive: active },
  teacher: { id: 'teacher-1', name: 'Docente de Violín' },
  subject: {
    id: 'subject-1',
    name: 'Violín - Grupo 5',
    courseName: '1º ESO',
  },
  baseClassGroup: { id: 'base-5', name: 'Grupo 5' },
  academicYear: {
    id: 'year-2025',
    name: '2025-2026',
    startDate: '2025-07-01',
    endDate: '2026-06-30',
  },
  compatibleGroups: [],
  equivalentOpenIssueCount: 6,
  equivalentStudentCount: 6,
  equivalentInactiveStudentCount: 1,
});

describe('AcademicMembershipMigrationPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const first = issue('issue-1', 'Primer alumno');
    const second = issue('issue-2', 'Segundo alumno', false);
    serviceMock.membershipMigrationIssues.mockResolvedValue([first, second]);
    serviceMock.membershipMigrationIssue.mockResolvedValue({
      ...first,
      equivalentIssues: [first, second],
    });
    serviceMock.previewMembershipMigrationResolution.mockResolvedValue({
      previewHash: 'a'.repeat(64),
      action: 'reconstruct_missing_group',
      issue: first,
      equivalentIssues: [first, second],
      compatibleGroups: [],
      targetGroup: null,
      effectiveFrom: '2025-07-01',
      effectiveTo: '2026-07-01',
      historicalResolution: true,
      affected: {
        issues: 6,
        students: 6,
        inactiveStudentAccounts: 1,
        membershipsToCreate: 6,
        createsTeachingAssignment: true,
        createsTeachingGroup: true,
      },
      blockers: [],
      warnings: [
        '1 cuenta de alumno está inactiva. Se conservará su historial finalizado sin reactivar ninguna cuenta.',
      ],
      canConfirm: true,
    });
  });

  it('agrupa las incidencias equivalentes como alumnado afectado y filtra por curso', async () => {
    render(<AcademicMembershipMigrationPanel academicYearId='year-2025' />);

    expect(await screen.findByText('6 alumno(s)')).toBeInTheDocument();
    expect(
      screen.getByText('1 cuenta(s) inactiva(s) · solo historial')
    ).toBeInTheDocument();
    expect(screen.queryByText('Primer alumno')).not.toBeInTheDocument();
    expect(serviceMock.membershipMigrationIssues).toHaveBeenCalledWith(
      'year-2025',
      'open'
    );
    expect(screen.getAllByRole('button', { name: /Revisar/ })).toHaveLength(1);
  });

  it('ofrece reconstrucción cuando no existe destino, muestra el lote y exige comprobar impacto', async () => {
    render(<AcademicMembershipMigrationPanel academicYearId='year-2025' />);
    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Revisar/ }))[0]
    );

    expect(
      await screen.findByText('2 caso(s) comparten exactamente este contexto')
    ).toBeInTheDocument();
    expect(screen.getAllByText('Primer alumno').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Segundo alumno').length).toBeGreaterThan(0);
    expect(
      screen.getByText('Reconstruir autorización y grupo histórico ausentes')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Confirmar resolución comprobada' })
    ).toBeDisabled();

    fireEvent.click(
      screen.getByRole('button', {
        name: /Comprobar impacto y compatibilidad/,
      })
    );

    expect(await screen.findByText('Comprobación previa')).toBeInTheDocument();
    expect(
      screen.getByText(
        '1 cuenta de alumno está inactiva. Se conservará su historial finalizado sin reactivar ninguna cuenta.'
      )
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: 'Confirmar resolución comprobada',
        })
      ).toBeEnabled()
    );
    expect(
      serviceMock.previewMembershipMigrationResolution
    ).toHaveBeenCalledWith(
      'issue-1',
      expect.objectContaining({
        action: 'reconstruct_missing_group',
        effectiveFrom: '2025-07-01',
        reason:
          'Regularización administrativa de pertenencias legacy del curso 2025-2026',
      })
    );
  }, 15_000);
});
