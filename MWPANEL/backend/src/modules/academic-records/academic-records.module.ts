import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicRecordsController } from './academic-records.controller';
import { AcademicRecordsService } from './academic-records.service';
import { AcademicRecordsSyncService } from './services/academic-records-sync.service';
import { ReportGeneratorService } from './services/report-generator.service';
import { ExpedienteBuilderService } from './services/expediente-builder.service';
import { LomloeProgressService } from './services/lomloe-progress.service';
import { FamilyReportVisibilityService } from './services/family-report-visibility.service';
import {
  AcademicRecord,
  AcademicRecordEntry,
  AcademicRecordGrade
} from './entities';
import { Student } from '../students/entities/student.entity';
import { AcademicYear as AcademicYearEntity } from '../students/entities/academic-year.entity';
import { CentralizedGrade } from '../grades/entities/centralized-grade.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { EvaluationPeriod } from '../evaluations/entities/evaluation-period.entity';
import { ActivityAssessment } from '../activities/entities/activity-assessment.entity';
import { TaskSubmission } from '../tasks/entities/task-submission.entity';
import { ExamGrade } from '../tasks/entities/exam-grade.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { SettingsModule } from '../settings/settings.module';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';
import { CriterionAssessmentModule } from '../criterion-assessment/criterion-assessment.module';
import { DuaModule } from '../dua/dua.module';
import { StudentReportsModule } from '../student-reports/student-reports.module';
import { GradesModule } from '../grades/grades.module';
import { CriterionAssessment } from '../criterion-assessment/entities/criterion-assessment.entity';
import { BasicKnowledgeAssessment } from '../criterion-assessment/entities/basic-knowledge-assessment.entity';
import { EvaluationCriterion } from '../competencies/entities/evaluation-criterion.entity';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { CriterionBasicKnowledge } from '../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { AcademicDocument, OfficialGradeProjectionRule } from './entities/academic-document.entity';
import { EvaluationSession } from '../evaluations/entities/evaluation-session.entity';
import { OfficialAcademicDocumentsService } from './services/official-academic-documents.service';
import { AcademicFollowUp, AcademicProcedure } from './entities/academic-follow-up.entity';
import { AcademicProceduresService } from './services/academic-procedures.service';
import { AcademicRecordTrajectoryService } from './services/academic-record-trajectory.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademicRecord,
      AcademicRecordEntry,
      AcademicRecordGrade,
      Student,
      AcademicYearEntity,
      CentralizedGrade,
      SubjectAssignment,
      EvaluationPeriod,
      ActivityAssessment,
      TaskSubmission,
      ExamGrade,
      AttendanceRecord,
      CriterionAssessment,
      BasicKnowledgeAssessment,
      EvaluationCriterion,
      BasicKnowledge,
      CriterionBasicKnowledge,
      AcademicDocument,
      OfficialGradeProjectionRule,
      EvaluationSession,
      AcademicFollowUp,
      AcademicProcedure,
    ]),
    SettingsModule,
    TeacherAccessModule,
    FamilyAccessModule,
    forwardRef(() => CriterionAssessmentModule),
    DuaModule,
    StudentReportsModule,
    // GradesModule -> AcademicYearsModule -> AcademicRecordsModule forma un ciclo;
    // forwardRef necesario para derivar en vivo la media del expediente (año activo).
    forwardRef(() => GradesModule),
  ],
  controllers: [AcademicRecordsController],
  providers: [AcademicRecordsService, AcademicRecordsSyncService, ReportGeneratorService, ExpedienteBuilderService, LomloeProgressService, FamilyReportVisibilityService, OfficialAcademicDocumentsService, AcademicProceduresService, AcademicRecordTrajectoryService],
  exports: [AcademicRecordsService, AcademicRecordsSyncService, ReportGeneratorService, ExpedienteBuilderService, LomloeProgressService, FamilyReportVisibilityService, OfficialAcademicDocumentsService, AcademicProceduresService, AcademicRecordTrajectoryService],
})
export class AcademicRecordsModule {}
