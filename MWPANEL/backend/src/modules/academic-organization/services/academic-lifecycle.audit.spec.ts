import { UserRole } from '../../users/entities/user.entity';
import { AcademicLifecycleService } from './academic-lifecycle.service';

describe('AcademicLifecycleService audit presentation', () => {
  it('resuelve una identidad legible del actor sin obligar a mostrar UUIDs', async () => {
    const dataSource = {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ total: 1 }])
        .mockResolvedValueOnce([
          {
            id: 'audit-1',
            actorUserId: 'user-1',
            actorDisplayName: 'Ada Lovelace',
          },
        ]),
    } as any;
    const service = new AcademicLifecycleService(
      dataSource,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    const result = await service.listAudit(
      { id: 'admin-1', role: UserRole.ADMIN },
      { academicYearId: 'year-1' }
    );

    expect(result.items[0].actorDisplayName).toBe('Ada Lovelace');
    const listSql = dataSource.query.mock.calls[1][0] as string;
    expect(listSql).toContain('AS "actorDisplayName"');
    expect(listSql).toContain('LEFT JOIN users actor_user');
    expect(listSql).toContain('LEFT JOIN user_profiles actor_profile');
    expect(listSql).toContain("ELSE 'Usuario no disponible'");
  });
});
