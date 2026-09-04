import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { IntegrationApiKeyService } from "./integration-api-key.service";

@Injectable()
export class IntegrationApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeys: IntegrationApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (!["GET", "HEAD"].includes(String(request.method || "").toUpperCase())) {
      throw new ForbiddenException(
        "La clave de integración es de solo lectura",
      );
    }

    const authorization = String(request.headers?.authorization || "");
    const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
    const bearer = match?.[1];
    const headerValue = request.headers?.["x-api-key"];
    const apiKeyHeader = Array.isArray(headerValue)
      ? headerValue[0]
      : String(headerValue || "") || undefined;
    if (bearer && apiKeyHeader && bearer !== apiKeyHeader) {
      throw new UnauthorizedException("Se han enviado dos claves diferentes");
    }
    const raw = bearer || apiKeyHeader;
    if (!raw || raw.length > 160)
      throw new UnauthorizedException("Falta clave API");

    request.integrationPrincipal = await this.apiKeys.authenticate(raw);
    return true;
  }
}
