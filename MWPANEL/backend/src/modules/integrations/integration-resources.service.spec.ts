import { NotFoundException } from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { IntegrationResourcesService } from './integration-resources.service';
import { IntegrationPrincipal } from './integration.types';

describe('IntegrationResourcesService', () => {
  const principal: IntegrationPrincipal = {
    id: '11111111-1111-4111-8111-111111111111',
    sub: '11111111-1111-4111-8111-111111111111',
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'teacher@example.com',
    role: UserRole.TEACHER,
    teacherId: '22222222-2222-4222-8222-222222222222',
    authType: 'api_key',
    apiKeyId: '33333333-3333-4333-8333-333333333333',
    apiKeyName: 'Hermes',
    scopes: ['teacher_panel:read'],
  };
  let dataSource: any;
  let service: IntegrationResourcesService;

  beforeEach(() => {
    dataSource = { query: jest.fn().mockResolvedValue([]) };
    service = new IntegrationResourcesService(dataSource);
  });

  it('keeps user-scoped resources available without a public.teachers profile', async () => {
    const withoutTeacher = { ...principal, teacherId: null };
    const descriptors = service.descriptors(withoutTeacher);

    expect(descriptors.find(item => item.resource === 'tasks')?.available).toBe(
      false
    );
    expect(
      descriptors.find(item => item.resource === 'schedule')?.available
    ).toBe(false);
    expect(
      descriptors.find(item => item.resource === 'staff-tasks')?.available
    ).toBe(true);
    expect(
      descriptors.find(item => item.resource === 'calendar-events')?.available
    ).toBe(true);

    const result = await service.read('tasks', withoutTeacher, { limit: 100 });
    expect(result.data).toEqual([]);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('uses owner-aware calendar predicates instead of the broad existing calendar endpoint', async () => {
    await service.read('calendar-events', principal, { limit: 25 });

    const [sql, params] = dataSource.query.mock.calls[0];
    expect(sql).toContain('sa."teacherId" = $2::uuid');
    expect(sql).toContain('calendar_event_groups');
    expect(sql).toContain('subject_assignment_class_groups');
    expect(sql).toContain('calendar_event_subjects');
    expect(params).toEqual([principal.id, principal.teacherId, 25]);
  });

  it('rejects resources that were not explicitly allowlisted', async () => {
    await expect(
      service.read('users', principal, { limit: 100 })
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});
