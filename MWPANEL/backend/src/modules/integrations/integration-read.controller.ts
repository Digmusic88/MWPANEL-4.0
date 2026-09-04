import {
  Controller,
  Get,
  Param,
  Query,
  Request,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { IntegrationResourceQueryDto } from './dto/integration-resource-query.dto';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';
import { IntegrationResourcesService } from './integration-resources.service';
import { IntegrationNoStoreInterceptor } from './integration-no-store.interceptor';
import {
  HERMES_READ_SCOPE,
  IntegrationPrincipal,
  MWPANEL_PLATFORM,
} from './integration.types';

@ApiTags('Integraciones - Hermes v1')
@ApiSecurity('integrationApiKey')
@Controller('integrations/v1')
@Public()
@UseGuards(IntegrationApiKeyGuard)
@UseInterceptors(IntegrationNoStoreInterceptor)
export class IntegrationReadController {
  constructor(private readonly resourcesService: IntegrationResourcesService) {}

  @Get('manifest')
  @ApiOperation({
    summary: 'Descubrir la version y recursos disponibles para Hermes',
  })
  manifest(@Request() request: any) {
    const principal = this.principal(request);
    return {
      service: 'MW Panel Teacher Integration API',
      platform: MWPANEL_PLATFORM,
      apiVersion: 'v1',
      authentication: {
        headers: ['Authorization: Bearer <api-key>', 'X-API-Key: <api-key>'],
        requiredScope: HERMES_READ_SCOPE,
      },
      readOnly: true,
      resources: this.resourcesService.descriptors(principal),
    };
  }

  @Get('me')
  @ApiOperation({ summary: 'Identidad docente asociada a la API key' })
  me(@Request() request: any) {
    const principal = this.principal(request);
    return {
      platform: MWPANEL_PLATFORM,
      user: {
        id: principal.id,
        email: principal.email,
        role: principal.role,
        teacherId: principal.teacherId,
      },
      credential: {
        id: principal.apiKeyId,
        name: principal.apiKeyName,
        scopes: principal.scopes,
      },
    };
  }

  @Get('resources')
  @ApiOperation({ summary: 'Listar los tipos de recurso habilitados' })
  resources(@Request() request: any) {
    return {
      platform: MWPANEL_PLATFORM,
      apiVersion: 'v1',
      data: this.resourcesService.descriptors(this.principal(request)),
    };
  }

  @Get('resources/:resource')
  @ApiOperation({ summary: 'Leer un recurso del panel docente' })
  readResource(
    @Request() request: any,
    @Param('resource') resource: string,
    @Query() query: IntegrationResourceQueryDto
  ) {
    return this.resourcesService.read(resource, this.principal(request), query);
  }

  private principal(request: any): IntegrationPrincipal {
    return request.integrationPrincipal || request.user;
  }
}
