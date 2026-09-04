import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { generateIntegrationApiKey } from './api-key.codec';
import { IntegrationApiKeysService } from './integration-api-keys.service';
import { HERMES_READ_SCOPE } from './integration.types';

function queryBuilderReturning(value: any) {
  return {
    addSelect: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(value),
  };
}

describe('IntegrationApiKeysService', () => {
  const activeTeacher = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'teacher@example.com',
    role: UserRole.TEACHER,
    isActive: true,
  };

  let apiKeysRepository: any;
  let usersRepository: any;
  let teachersRepository: any;
  let transactionManager: any;
  let service: IntegrationApiKeysService;

  beforeEach(() => {
    usersRepository = {
      findOne: jest.fn().mockResolvedValue(activeTeacher),
    };
    apiKeysRepository = {
      create: jest.fn(value => value),
      save: jest.fn(async value => ({
        id: '22222222-2222-4222-8222-222222222222',
        createdAt: new Date('2026-08-30T10:00:00Z'),
        ...value,
      })),
      find: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    transactionManager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM public.users')) {
          return [await usersRepository.findOne()];
        }
        if (sql.includes('count(*)')) return [{ count: 0 }];
        return [];
      }),
      getRepository: jest.fn().mockReturnValue(apiKeysRepository),
    };
    apiKeysRepository.manager = {
      transaction: jest.fn(callback => callback(transactionManager)),
      query: transactionManager.query,
    };
    teachersRepository = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: '33333333-3333-4333-8333-333333333333' }),
    };
    service = new IntegrationApiKeysService(
      apiKeysRepository,
      usersRepository,
      teachersRepository
    );
  });

  it('returns the raw secret once while persisting only its hash and safe prefix', async () => {
    const result = await service.createForTeacher(activeTeacher.id, {
      name: 'Hermes local',
    });
    const persisted = apiKeysRepository.create.mock.calls[0][0];

    expect(result.apiKey).toMatch(/^mwpk_v1_/);
    expect(persisted).not.toHaveProperty('apiKey');
    expect(persisted).not.toHaveProperty('raw');
    expect(persisted.secretHash).toHaveLength(64);
    expect(persisted.keyPrefix).toMatch(/^mwpk_v1_[0-9a-f-]{36}_$/i);
    expect(result.keyPrefix).toBe(persisted.keyPrefix);
    expect(result.scopes).toEqual([HERMES_READ_SCOPE]);
  });

  it('authenticates an active teacher and allows teacherId to be null', async () => {
    const generated = generateIntegrationApiKey();
    const key = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Hermes',
      purpose: 'hermes',
      scopes: [HERMES_READ_SCOPE],
      secretHash: generated.hash,
      revokedAt: null,
      expiresAt: null,
      owner: activeTeacher,
    };
    apiKeysRepository.createQueryBuilder.mockReturnValue(
      queryBuilderReturning(key)
    );
    teachersRepository.findOne.mockResolvedValue(null);

    const principal = await service.authenticate(generated.raw);

    expect(principal.id).toBe(activeTeacher.id);
    expect(principal.teacherId).toBeNull();
    expect(principal.authType).toBe('api_key');
    expect(transactionManager.query).toHaveBeenCalledWith(
      expect.stringContaining('last_used_at < now()'),
      [key.id, 'mwpanel']
    );
  });

  it('rejects a revoked key and a key without the stable read scope', async () => {
    const generated = generateIntegrationApiKey();
    const base = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Hermes',
      purpose: 'hermes',
      expiresAt: null,
      owner: activeTeacher,
    };

    apiKeysRepository.createQueryBuilder.mockReturnValueOnce(
      queryBuilderReturning({
        ...base,
        secretHash: generated.hash,
        scopes: [HERMES_READ_SCOPE],
        revokedAt: new Date(),
      })
    );
    await expect(service.authenticate(generated.raw)).rejects.toBeInstanceOf(
      UnauthorizedException
    );

    apiKeysRepository.createQueryBuilder.mockReturnValueOnce(
      queryBuilderReturning({
        ...base,
        secretHash: generated.hash,
        scopes: [],
        revokedAt: null,
      })
    );
    await expect(service.authenticate(generated.raw)).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });

  it('does not allow a non-teacher to create credentials', async () => {
    usersRepository.findOne.mockResolvedValue({
      ...activeTeacher,
      role: UserRole.ADMIN,
    });

    await expect(
      service.createForTeacher(activeTeacher.id, { name: 'Nope' })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enforces the shared limit of ten active keys under the user-row lock', async () => {
    transactionManager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.users')) return [activeTeacher];
      if (sql.includes('count(*)')) return [{ count: 10 }];
      return [];
    });

    await expect(
      service.createForTeacher(activeTeacher.id, { name: 'Key 11' })
    ).rejects.toBeInstanceOf(ConflictException);
    expect(apiKeysRepository.save).not.toHaveBeenCalled();
  });
});
