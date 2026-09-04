import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import { AuthenticatedAcademicActor } from './academic-organization.types';
import {
  ArchiveAcademicCalendarEntryDto,
  CreateAcademicCalendarEntryDto,
  UpdateAcademicCalendarEntryDto,
} from './dto/academic-calendar.dto';
import { AcademicCalendarService } from './services/academic-calendar.service';

const strictCalendarValidation = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  skipMissingProperties: false,
  transformOptions: { enableImplicitConversion: false },
});

@ApiTags('academic-organization-calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(strictCalendarValidation)
@Controller('academic-organization/calendar')
export class AcademicCalendarController {
  constructor(private readonly calendar: AcademicCalendarService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  list(
    @Request() request: any,
    @Query('academicYearId', ParseUUIDPipe) academicYearId: string
  ) {
    return this.calendar.list(this.actor(request), academicYearId);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(
    @Request() request: any,
    @Body() dto: CreateAcademicCalendarEntryDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.calendar.create(this.actor(request), dto, idempotencyKey);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) entryId: string,
    @Body() dto: UpdateAcademicCalendarEntryDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.calendar.update(
      this.actor(request),
      entryId,
      dto,
      idempotencyKey
    );
  }

  @Post(':id/archive')
  @Roles(UserRole.ADMIN)
  archive(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) entryId: string,
    @Body() dto: ArchiveAcademicCalendarEntryDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.calendar.archive(
      this.actor(request),
      entryId,
      dto,
      idempotencyKey
    );
  }

  private actor(request: any): AuthenticatedAcademicActor {
    return {
      id: request.user?.id || request.user?.sub || request.user?.userId,
      role: request.user?.role,
    };
  }
}
