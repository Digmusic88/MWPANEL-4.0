import type { AcademicTransferRequest } from '@/services/academicOrganizationService';

type TransferActor = {
  id?: string;
  role?: string;
};

export const canViewAcademicTransferRequests = (actor?: TransferActor) =>
  actor?.role === 'admin' || actor?.role === 'teacher';

export const canResolveAcademicTransferRequest = (
  request: AcademicTransferRequest,
  actor?: TransferActor
) => {
  if (request.status !== 'pending' || !actor?.id) return false;
  if (actor.role === 'admin') return true;
  if (actor.role !== 'teacher' || request.requestedByUserId === actor.id) {
    return false;
  }
  return Boolean(
    request.sourceDecisions?.some(
      decision =>
        decision.status === 'pending' &&
        decision.requestedApproverUserId === actor.id
    )
  );
};
