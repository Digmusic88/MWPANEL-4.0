import { CommunicationsService } from './communications.service';
import { UserRole } from '../users/entities/user.entity';

describe('CommunicationsService — búsqueda histórica de mensajes', () => {
  it('busca en base de datos antes de paginar y mantiene el ámbito del usuario', async () => {
    const queryBuilder: any = {
      leftJoinAndSelect: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      orderBy: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    Object.keys(queryBuilder).forEach(key => {
      if (key !== 'getManyAndCount') queryBuilder[key].mockReturnValue(queryBuilder);
    });

    const service = Object.create(CommunicationsService.prototype) as any;
    service.userRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'student-user', role: UserRole.STUDENT }),
    };
    service.messageRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };

    await service.findAllMessages('student-user', {
      search: 'mensaje antiguo',
      page: '2',
      limit: '50',
    });

    const clauses = queryBuilder.andWhere.mock.calls.map((call: any[]) => call[0]).join('\n');
    expect(clauses).toContain('message.senderId = :userId');
    expect(clauses).toContain('message.content ILIKE :search');
    // TypeORM preserves camelCase aliases with double quotes in PostgreSQL.
    // Every raw search condition must quote them too or PostgreSQL lowercases
    // the alias and raises `missing FROM-clause entry`.
    expect(clauses).toContain('"senderProfile"."firstName"');
    expect(clauses).toContain('"recipientProfile"."firstName"');
    expect(clauses).toContain('"targetGroup".name');
    expect(clauses).toContain('"studentProfile"."firstName"');
    expect(clauses).not.toMatch(/(?<!")senderProfile\."firstName"/);
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('message.subject ILIKE :search'),
      { search: '%mensaje antiguo%' },
    );
    expect(queryBuilder.skip).toHaveBeenCalledWith(50);
    expect(queryBuilder.take).toHaveBeenCalledWith(50);
  });

  it('limita la longitud del término para proteger la consulta', async () => {
    const queryBuilder: any = {
      leftJoinAndSelect: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      orderBy: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    Object.keys(queryBuilder).forEach(key => {
      if (key !== 'getManyAndCount') queryBuilder[key].mockReturnValue(queryBuilder);
    });
    const service = Object.create(CommunicationsService.prototype) as any;
    service.userRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'family-user', role: UserRole.FAMILY }),
    };
    service.messageRepository = { createQueryBuilder: jest.fn().mockReturnValue(queryBuilder) };

    await service.findAllMessages('family-user', {
      search: `  ${'a'.repeat(180)}  `,
      page: '1',
    });

    const searchCall = queryBuilder.andWhere.mock.calls.find((call: any[]) =>
      String(call[0]).includes('message.subject ILIKE :search'),
    );
    expect(searchCall[1].search).toBe(`%${'a'.repeat(120)}%`);
  });
});
