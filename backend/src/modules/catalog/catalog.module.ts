import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { AcademicYear, Service, Program, Group } from './entities';
import { CatalogController } from './catalog.controller';
import { StaffRole } from '../../common/staff-role.entity';
import { AcademicYearLinkService } from './academic-year-link.service';

@Module({
  imports: [TypeOrmModule.forFeature([AcademicYear, Service, Program, Group, StaffRole]), JwtModule.register({})],
  controllers: [CatalogController],
  providers: [AcademicYearLinkService],
})
export class CatalogModule {}
