import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Teacher } from '../teachers/entities/teacher.entity';
import { User, UserRole } from '../users/entities/user.entity';
import {
  generateIntegrationApiKey,
  parseIntegrationApiKey,
  verifyIntegrationApiKeyHash,
} from './api-key.codec';
import { CreateIntegrationApiKeyDto } from './dto/create-integration-api-key.dto';
import { IntegrationApiKey } from './entities/integration-api-key.entity';
import {
  HERMES_READ_SCOPE,
  IntegrationPrincipal,
  MWPANEL_PLATFORM,
} from './integration.types';

export interface IntegrationApiKeyMetadata {
  id: string;
  name: string;
  purpose: string;
  keyPrefix: string;
  scopes: string[];
  createdByPlatform: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  lastUsedPlatform: string | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  active: boolean;
}

export interface CreatedIntegrationApiKey extends IntegrationApiKeyMetadata {
  /** Returned once. It cannot be recovered from the database. */
  apiKey: string;
}

export const MAX_ACTIVE_INTEGRATION_API_KEYS = 10;

@Injectable()
export class IntegrationApiKeysService {
  private readonly logger = new Logger(IntegrationApiKeysService.name);

  constructor(
    @InjectRepository(IntegrationApiKey)
    private readonly apiKeysRepository: Repository<IntegrationApiKey>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Teacher)
    private readonly teachersRepository: Repository<Teacher>
  ) {}

  async createForTeacher(
    userId: string,
    dto: CreateIntegrationApiKeyDto
  ): Promise<CreatedIntegrationApiKey> {
    if (dto.expiresAt && dto.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'La fecha de expiracion debe estar en el futuro'
      );
    }

    const generated = generateIntegrationApiKey();
    const saved = await this.apiKeysRepository.manager.transaction(
      async manager => {
        // Both platforms lock the same canonical user row. This makes the limit
        // race-safe even when keys are created concurrently from different apps.
        const users = await manager.query(
          `SELECT id, role, "isActive" AS "isActive"
         FROM public.users
         WHERE id = $1
         FOR UPDATE`,
          [userId]
        );
        const user = users[0];
        if (!user || !user.isActive) {
          throw new UnauthorizedException('Usuario no autorizado');
        }
        if (user.role !== UserRole.TEACHER) {
          throw new ForbiddenException(
            'Solo el profesorado puede gestionar API keys'
          );
        }

        const counts = await manager.query(
          `SELECT count(*)::int AS count
         FROM public.integration_api_keys
         WHERE owner_user_id = $1
           AND purpose = 'hermes'
           AND revoked_at IS NULL
           AND (expires_at IS NULL OR expires_at > now())`,
          [userId]
        );
        if (Number(counts[0]?.count || 0) >= MAX_ACTIVE_INTEGRATION_API_KEYS) {
          throw new ConflictException(
            `No se pueden tener mas de ${MAX_ACTIVE_INTEGRATION_API_KEYS} API keys activas`
          );
        }

        const repository = manager.getRepository(IntegrationApiKey);
        const entity = repository.create({
          id: generated.id,
          ownerUserId: userId,
          name: dto.name?.trim() || 'Hermes',
          purpose: 'hermes',
          secretHash: generated.hash,
          keyPrefix: generated.prefix,
          scopes: [HERMES_READ_SCOPE],
          createdByPlatform: MWPANEL_PLATFORM,
          expiresAt: dto.expiresAt || null,
          lastUsedAt: null,
          lastUsedPlatform: null,
          revokedAt: null,
        });
        return repository.save(entity);
      }
    );

    return {
      ...this.toMetadata(saved),
      apiKey: generated.raw,
    };
  }

  async listForTeacher(userId: string): Promise<IntegrationApiKeyMetadata[]> {
    await this.requireActiveTeacher(userId);
    const keys = await this.apiKeysRepository.find({
      where: {
        ownerUserId: userId,
        purpose: 'hermes',
      },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return keys.map(key => this.toMetadata(key));
  }

  async revokeForTeacher(userId: string, keyId: string): Promise<void> {
    await this.requireActiveTeacher(userId);
    const key = await this.apiKeysRepository.findOne({
      where: {
        id: keyId,
        ownerUserId: userId,
        purpose: 'hermes',
        revokedAt: IsNull(),
      },
    });
    if (!key) {
      throw new NotFoundException('API key activa no encontrada');
    }

    key.revokedAt = new Date();
    await this.apiKeysRepository.save(key);
  }

  async authenticate(raw: string): Promise<IntegrationPrincipal> {
    const parsed = parseIntegrationApiKey(raw);
    if (!parsed) {
      throw new UnauthorizedException('API key invalida');
    }

    const key = await this.apiKeysRepository
      .createQueryBuilder('apiKey')
      .addSelect('apiKey.secretHash')
      .leftJoinAndSelect('apiKey.owner', 'owner')
      .where('apiKey.id = :id', { id: parsed.id })
      .andWhere('apiKey.purpose = :purpose', { purpose: 'hermes' })
      .getOne();

    if (
      !key ||
      !verifyIntegrationApiKeyHash(raw, key.secretHash) ||
      key.revokedAt ||
      (key.expiresAt && key.expiresAt.getTime() <= Date.now()) ||
      !key.owner ||
      !key.owner.isActive ||
      key.owner.role !== UserRole.TEACHER
    ) {
      throw new UnauthorizedException('API key invalida');
    }
    if (!key.scopes?.includes(HERMES_READ_SCOPE)) {
      throw new ForbiddenException(
        'La API key no tiene permiso de lectura del panel docente'
      );
    }

    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: key.owner.id } },
      select: { id: true },
    });

    // Usage telemetry is deliberately fail-soft: a read remains available if
    // the non-security-critical timestamp update has a transient failure.
    try {
      await this.apiKeysRepository.manager.query(
        `UPDATE public.integration_api_keys
         SET last_used_at = now(), last_used_platform = $2
         WHERE id = $1
           AND (
             last_used_at IS NULL
             OR last_used_at < now() - interval '5 minutes'
           )`,
        [key.id, MWPANEL_PLATFORM]
      );
    } catch (error) {
      this.logger.warn(
        `Could not update last-used metadata for integration key ${key.id}`
      );
    }

    return {
      id: key.owner.id,
      sub: key.owner.id,
      userId: key.owner.id,
      email: key.owner.email,
      role: UserRole.TEACHER,
      teacherId: teacher?.id || null,
      authType: 'api_key',
      apiKeyId: key.id,
      apiKeyName: key.name,
      scopes: [...key.scopes],
    };
  }

  private async requireActiveTeacher(userId: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Usuario no autorizado');
    }
    if (user.role !== UserRole.TEACHER) {
      throw new ForbiddenException(
        'Solo el profesorado puede gestionar API keys'
      );
    }
    return user;
  }

  private toMetadata(key: IntegrationApiKey): IntegrationApiKeyMetadata {
    return {
      id: key.id,
      name: key.name,
      purpose: key.purpose,
      keyPrefix: key.keyPrefix,
      scopes: [...(key.scopes || [])],
      createdByPlatform: key.createdByPlatform,
      createdAt: key.createdAt,
      lastUsedAt: key.lastUsedAt,
      lastUsedPlatform: key.lastUsedPlatform,
      expiresAt: key.expiresAt,
      revokedAt: key.revokedAt,
      active:
        !key.revokedAt &&
        (!key.expiresAt || key.expiresAt.getTime() > Date.now()),
    };
  }
}
