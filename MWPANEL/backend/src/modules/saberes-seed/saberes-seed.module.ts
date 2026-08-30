import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { Subject } from '../students/entities/subject.entity';
import { Cycle } from '../students/entities/cycle.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { SaberesCycleReseedService } from './saberes-cycle-reseed.service';
import { SaberesSeedController } from './saberes-seed.controller';

@Module({
  imports: [TypeOrmModule.forFeature([BasicKnowledge, Subject, Cycle, EducationalLevel])],
  providers: [SaberesCycleReseedService],
  controllers: [SaberesSeedController],
})
export class SaberesSeedModule {}
