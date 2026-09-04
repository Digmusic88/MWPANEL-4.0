import { UserRole } from '../../users/entities/user.entity';
import { AcademicOrganizationService } from './academic-organization.service';

describe('AcademicOrganizationService schedule reads', () => {
  const dataSource = { manager: { query: jest.fn() }, query: jest.fn() };
  const service = new AcademicOrganizationService(
    dataSource as any,
    {} as any,
    {} as any,
    {} as any
  );

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(service as any, 'getScopedGroupIds')
      .mockResolvedValue(null);
  });

  it('normaliza el día numérico que PostgreSQL devuelve como etiqueta de enum', async () => {
    dataSource.query.mockResolvedValue([
      {
        id: 'session-1',
        subjectAssignmentId: 'group-1',
        dayOfWeek: '4',
        startTime: '09:00:00',
        endTime: '09:50:00',
      },
    ]);

    const result = await service.listSessions(
      { id: 'admin-1', role: UserRole.ADMIN },
      'year-1'
    );

    expect(result).toEqual({
      items: [
        expect.objectContaining({
          id: 'session-1',
          dayOfWeek: 4,
        }),
      ],
      total: 1,
    });
  });
});
