import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  ForbiddenException,
} from "@nestjs/common";
import { IsOptional, IsString, Matches, MaxLength } from "class-validator";
import { SecretariaAuthGuard } from "../../common/secretaria-auth.guard";
import { IntegrationApiKeyService } from "./integration-api-key.service";

class CreateIntegrationApiKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/\S/, { message: "El nombre no puede estar vacío" })
  name?: string;
}

@Controller("secretaria/integrations/api-keys")
@UseGuards(SecretariaAuthGuard)
export class IntegrationApiKeysController {
  constructor(private readonly apiKeys: IntegrationApiKeyService) {}

  private publicMetadata(metadata: any) {
    // Proyección explícita: aunque el servicio gane campos internos en el futuro,
    // este endpoint nunca serializará por accidente secret_hash ni la clave en claro.
    return {
      id: metadata.id,
      name: metadata.name,
      purpose: metadata.purpose,
      prefix: metadata.keyPrefix,
      scopes: metadata.scopes,
      createdByPlatform: metadata.createdByPlatform,
      createdAt: metadata.createdAt,
      lastUsedAt: metadata.lastUsedAt,
      lastUsedPlatform: metadata.lastUsedPlatform,
      expiresAt: metadata.expiresAt,
      revokedAt: metadata.revokedAt,
      active: metadata.active,
    };
  }

  private interactiveUserId(request: any): string {
    // Un token de acceso interno representa al profesor para revisar su panel,
    // pero no debe permitir que quien le suplanta cree o revoque sus credenciales.
    if (request.user?.impersonatedBy) {
      throw new ForbiddenException(
        "No puedes gestionar claves durante un acceso interno",
      );
    }
    return request.user.id;
  }

  @Get()
  async list(@Req() request: any) {
    const keys = await this.apiKeys.listForTeacher(
      this.interactiveUserId(request),
    );
    return { data: keys.map((key) => this.publicMetadata(key)) };
  }

  @Post()
  async create(@Req() request: any, @Body() body: CreateIntegrationApiKeyDto) {
    const created = await this.apiKeys.createForTeacher(
      this.interactiveUserId(request),
      body?.name,
    );
    const { key: apiKey, ...metadata } = created;
    return { apiKey, key: this.publicMetadata(metadata) };
  }

  @Delete(":id")
  revoke(@Req() request: any, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.apiKeys.revokeForTeacher(this.interactiveUserId(request), id);
  }
}
