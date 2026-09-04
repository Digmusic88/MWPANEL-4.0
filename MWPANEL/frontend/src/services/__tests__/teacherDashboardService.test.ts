import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiClientMock } = vi.hoisted(() => ({
  apiClientMock: { get: vi.fn() },
}));

vi.mock('../apiClient', () => ({ default: apiClientMock }));

import { academiaWeeklyMinutes } from '../academiaService';
import { teacherDashboardService } from '../teacherDashboardService';

describe('teacher dashboard — carga lectiva de mañana y tarde', () => {
  beforeEach(() => apiClientMock.get.mockReset());

  it('suma las franjas reales de tarde y no duplica una misma franja', () => {
    expect(academiaWeeklyMinutes([
      { id: 'slot-1', groupId: 'group-1', weekday: 1, startTime: '16:30', endTime: '17:15' },
      { id: 'slot-1', groupId: 'group-1', weekday: 1, startTime: '16:30', endTime: '17:15' },
      { id: 'slot-2', groupId: 'group-1', weekday: 3, startTime: '18:00', endTime: '19:00' },
      { id: 'invalid', groupId: 'group-1', weekday: 4, startTime: '19:00', endTime: '18:00' },
    ])).toBe(105);
  });

  it('devuelve en el KPI el total combinado y conserva el desglose', async () => {
    apiClientMock.get
      .mockResolvedValueOnce({
        data: {
          teacher: { firstName: 'Diego', department: '', position: 'Profesor', specialties: [] },
          academicYear: '2026-2027',
          kpis: { totalClasses: 2, totalStudents: 29, totalSubjects: 2, weeklyHours: 3.5 },
          pending: { grading: 0, attendance: 0 },
          recentEvaluations: [],
        },
      })
      .mockResolvedValueOnce({
        data: [
          { id: 'afternoon-1', groupId: 'g1', weekday: 2, startTime: '16:00', endTime: '17:30' },
        ],
      });

    const overview = await teacherDashboardService.getOverview();

    expect(overview.kpis.academicWeeklyHours).toBe(3.5);
    expect(overview.kpis.afternoonWeeklyHours).toBe(1.5);
    expect(overview.kpis.weeklyHours).toBe(5);
    expect(apiClientMock.get).toHaveBeenNthCalledWith(1, '/teachers/dashboard/overview');
    expect(apiClientMock.get).toHaveBeenNthCalledWith(2, '/teacher/academia/schedule', {
      params: { academicYearId: undefined, groupId: undefined },
    });
  });

  it('mantiene el recuento académico si Secretaría no está disponible', async () => {
    apiClientMock.get
      .mockResolvedValueOnce({
        data: {
          teacher: { firstName: 'Diego', department: '', position: 'Profesor', specialties: [] },
          academicYear: '2026-2027',
          kpis: { totalClasses: 1, totalStudents: 2, totalSubjects: 1, weeklyHours: 2 },
          pending: { grading: 0, attendance: 0 },
          recentEvaluations: [],
        },
      })
      .mockRejectedValueOnce(new Error('Secretaría no disponible'));

    const overview = await teacherDashboardService.getOverview();

    expect(overview.kpis.weeklyHours).toBe(2);
    expect(overview.kpis.afternoonWeeklyHours).toBe(0);
  });
});
