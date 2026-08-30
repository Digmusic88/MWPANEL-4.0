import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RubricCriterionBasicKnowledge } from './entities/rubric-criterion-basic-knowledge.entity';
import { RubricCriterion } from '../activities/entities/rubric-criterion.entity';
import { Rubric } from '../activities/entities/rubric.entity';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { EvaluationCriterion } from '../competencies/entities/evaluation-criterion.entity';
import { CriterionBasicKnowledge } from '../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { Subject } from '../students/entities/subject.entity';
import { RubricCriterionKnowledgeService } from './services/rubric-criterion-knowledge.service';
import { RubricCriterionKnowledgeController } from './rubric-criterion-knowledge.controller';
import { CriterionKnowledgeModule } from '../criterion-knowledge/criterion-knowledge.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RubricCriterionBasicKnowledge,
      RubricCriterion,
      BasicKnowledge,
      EvaluationCriterion,
      CriterionBasicKnowledge,
      Rubric,
      SubjectAssignment,
      Subject,
    ]),
    CriterionKnowledgeModule,
  ],
  providers: [RubricCriterionKnowledgeService],
  controllers: [RubricCriterionKnowledgeController],
  exports: [RubricCriterionKnowledgeService],
})
export class RubricCriterionKnowledgeModule {}
