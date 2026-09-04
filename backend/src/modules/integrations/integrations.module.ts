import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SecretariaAuthGuard } from "../../common/secretaria-auth.guard";
import { StaffRole } from "../../common/staff-role.entity";
import { IntegrationApiKeyGuard } from "./integration-api-key.guard";
import { IntegrationApiKeyService } from "./integration-api-key.service";
import { IntegrationApiKeysController } from "./integration-api-keys.controller";
import { TeacherIntegrationsController } from "./teacher-integrations.controller";
import { TeacherIntegrationResourcesService } from "./teacher-integration-resources.service";

@Module({
  imports: [JwtModule.register({}), TypeOrmModule.forFeature([StaffRole])],
  controllers: [IntegrationApiKeysController, TeacherIntegrationsController],
  providers: [
    SecretariaAuthGuard,
    IntegrationApiKeyGuard,
    IntegrationApiKeyService,
    TeacherIntegrationResourcesService,
  ],
})
export class IntegrationsModule {}
