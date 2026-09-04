import { describe, expect, it } from 'vitest';
import { normalizeWorkspace } from '../lessonsApi';

describe('lessonsApi workspace normalization', () => {
  it('keeps a historical library visible with its academic year and real active counts', () => {
    const workspace = normalizeWorkspace({
      id: 'historical-workspace',
      isHistorical: true,
      historicalSubject: { id: 'subject-1', name: 'Ciencias' },
      historicalAcademicYear: { id: 'year-1', name: '2025-2026' },
      folders: [
        {
          id: 'lesson-1',
          isActive: true,
          resources: [
            { id: 'resource-1', type: 'FILE', isActive: true },
            { id: 'resource-2', type: 'WEB_LINK', isActive: false },
          ],
        },
        { id: 'lesson-2', isActive: false, resources: [] },
      ],
    });

    expect(workspace.subject?.name).toBe('Ciencias');
    expect((workspace.academicYear as { name: string }).name).toBe('2025-2026');
    expect(workspace.stats).toEqual({
      totalFolders: 1,
      totalResources: 1,
      resourcesByType: { FILE: 1 },
    });
  });
});
