import { Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { SaberesCycleReseedService } from './saberes-cycle-reseed.service';

@Controller('saberes-seed')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SaberesSeedController {
  constructor(private readonly service: SaberesCycleReseedService) {}

  @Post('reseed-cycles')
  @Roles(UserRole.ADMIN)
  reseed() {
    return this.service.reseedCycles();
  }
}
