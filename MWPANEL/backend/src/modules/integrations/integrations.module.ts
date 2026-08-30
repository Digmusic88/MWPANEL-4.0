import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Teacher } from '../teachers/entities/teacher.entity';
import { User } from '../users/entities/user.entity';
import { IntegrationApiKeysController } from './integration-api-keys.controller';
import { IntegrationApiKeysService } from './integration-api-keys.service';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';
import { IntegrationReadController } from './integration-read.controller';
import { IntegrationResourcesService } from './integration-resources.service';
import { IntegrationApiKey } from './entities/integration-api-key.entity';
import { IntegrationNoStoreInterceptor } from './integration-no-store.interceptor';

@Module({
  imports: [TypeOrmModule.forFeature([IntegrationApiKey, User, Teacher])],
  controllers: [IntegrationApiKeysController, IntegrationReadController],
  providers: [
    IntegrationApiKeysService,
    IntegrationApiKeyGuard,
    IntegrationResourcesService,
    IntegrationNoStoreInterceptor,
  ],
  exports: [IntegrationApiKeysService],
})
export class IntegrationsModule {}
