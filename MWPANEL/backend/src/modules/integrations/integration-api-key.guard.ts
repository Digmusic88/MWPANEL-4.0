import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { extractIntegrationApiKey } from './api-key.codec';
import { IntegrationApiKeysService } from './integration-api-keys.service';

@Injectable()
export class IntegrationApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeysService: IntegrationApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const method = String(request.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      throw new ForbiddenException(
        'Las API keys de Hermes son de solo lectura'
      );
    }

    const raw = extractIntegrationApiKey(request.headers || {});
    if (!raw) {
      throw new UnauthorizedException('Falta API key');
    }

    const principal = await this.apiKeysService.authenticate(raw);
    request.user = principal;
    request.integrationPrincipal = principal;
    return true;
  }
}
