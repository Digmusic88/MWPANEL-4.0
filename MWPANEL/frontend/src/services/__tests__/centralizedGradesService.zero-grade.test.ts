import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../apiClient';
import { centralizedGradesService } from '../centralizedGradesService';

vi.mock('../apiClient', () => ({
  default: { get: vi.fn() },
}));

const student = (id: string) => ({ id, fullName: `Alumno ${id}`, enrollmentNumber: id });

describe('centralizedGradesService zero/null contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preserves a real zero and keeps an ungraded row as null', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      data: {
        grades: [
          { student: student('zero'), finalGrade: 0, hasData: true, lastUpdate: '2026-07-29T10:00:00.000Z' },
          { student: student('empty'), finalGrade: null, hasData: false },
        ],
      },
    } as any);

    const rows = await centralizedGradesService.getClassGrades('assignment-1');

    expect(rows[0]).toMatchObject({ finalGrade: 0, hasData: true });
    expect(rows[1]).toMatchObject({ finalGrade: null, hasData: false, lastUpdate: null });
  });
});
