import { SyncGradedExamSubmissions1792640000000 } from './1792640000000-SyncGradedExamSubmissions';

describe('SyncGradedExamSubmissions migration', () => {
  it('repara mediante upsert sin modificar la fuente exam_grades', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const migration = new SyncGradedExamSubmissions1792640000000();

    await migration.up({ query } as any);

    const sql = query.mock.calls[0][0] as string;
    expect(sql).toContain('FROM exam_grades eg');
    expect(sql).toContain('ON CONFLICT ("taskId", "studentId") DO UPDATE SET');
    expect(sql).toContain("status = 'graded'");
    expect(sql).toContain('"isGraded" = true');
    expect(sql).not.toMatch(/UPDATE\s+exam_grades/i);
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
  });
});
