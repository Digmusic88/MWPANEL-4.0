import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CreateIntegrationApiKeyDto } from './dto/create-integration-api-key.dto';
import {
  IntegrationApiKeyMetadata,
  IntegrationApiKeysService,
} from './integration-api-keys.service';
import { IntegrationNoStoreInterceptor } from './integration-no-store.interceptor';

@ApiTags('Integraciones - API keys')
@ApiBearerAuth()
@Controller('integrations/api-keys')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(IntegrationNoStoreInterceptor)
@Roles(UserRole.TEACHER)
export class IntegrationApiKeysController {
  constructor(private readonly apiKeysService: IntegrationApiKeysService) {}

  @Get()
  @ApiOperation({ summary: 'Listar las API keys de integracion del profesor' })
  async list(@Request() request: any) {
    const keys = await this.apiKeysService.listForTeacher(
      this.interactiveUserId(request)
    );
    return {
      data: keys.map(key => this.publicMetadata(key)),
    };
  }

  @Post()
  @ApiOperation({
    summary:
      'Crear una API key compartida para Hermes (se muestra una sola vez)',
  })
  async create(
    @Request() request: any,
    @Body() dto: CreateIntegrationApiKeyDto
  ) {
    const created = await this.apiKeysService.createForTeacher(
      this.interactiveUserId(request),
      dto
    );
    const { apiKey, ...metadata } = created;
    return {
      apiKey,
      key: this.publicMetadata(metadata),
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revocar una API key del profesor' })
  async revoke(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) id: string
  ): Promise<void> {
    await this.apiKeysService.revokeForTeacher(
      this.interactiveUserId(request),
      id
    );
  }

  private interactiveUserId(request: any): string {
    if (request.user?.impersonatedBy || request.user?.impBy) {
      throw new ForbiddenException(
        'No puedes gestionar API keys durante una impersonación'
      );
    }
    return request.user?.sub || request.user?.id || request.user?.userId;
  }

  private publicMetadata(key: IntegrationApiKeyMetadata) {
    // Explicit projection prevents a future internal field (especially the
    // secret hash) from being serialized accidentally by object spreading.
    return {
      id: key.id,
      name: key.name,
      prefix: key.keyPrefix,
      scopes: key.scopes,
      createdAt: key.createdAt,
      lastUsedAt: key.lastUsedAt,
      expiresAt: key.expiresAt,
      revokedAt: key.revokedAt,
    };
  }
}
