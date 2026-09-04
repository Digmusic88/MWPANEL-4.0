import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GradesService } from './grades.service';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { TaskSubmission } from '../tasks/entities/task-submission.entity';
import { ActivityAssessment } from '../activities/entities/activity-assessment.entity';
import { ExamGrade } from '../tasks/entities/exam-grade.entity';
import { Evaluation } from '../evaluations/entities/evaluation.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { FamilyStudent } from '../users/entities/family.entity';

function mockQueryBuilder(result: any[]) {
  const qb: any = {};
  ['leftJoinAndSelect', 'where', 'andWhere'].forEach((m) => {
    qb[m] = jest.fn().mockReturnValue(qb);
  });
  qb.getMany = jest.fn().mockResolvedValue(result);
  return qb;
}

describe('GradesService — alumnos inactivos', () => {
  let service: GradesService;

  const repository = {
    find: jest.fn(),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    manager: { findOne: jest.fn() },
  };

  beforeEach(async () => {
    const entities = [
      Student,
      Teacher,
      TaskSubmission,
      ActivityAssessment,
      ExamGrade,
      Evaluation,
      SubjectAssignment,
      ClassGroup,
      FamilyStudent,
    ];

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GradesService,
        ...entities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: repository,
        })),
      ],
    }).compile();

    service = module.get(GradesService);
    jest.clearAllMocks();
  });

  it('getSchoolGradesOverview filtra por studentUser.isActive preservando grupos vacíos', async () => {
    const qb = mockQueryBuilder([]);
    repository.createQueryBuilder.mockReturnValue(qb);

    await service.getSchoolGradesOverview({}, 'admin-1');

    expect(qb.andWhere).toHaveBeenCalledWith('(studentUser.id IS NULL OR studentUser.isActive = true)');
  });

  it('getSchoolGradesOverview con filtro por nivel no descarta el filtro de isActive (regresión: .where() reseteaba condiciones previas)', async () => {
    const qb = mockQueryBuilder([]);
    repository.createQueryBuilder.mockReturnValue(qb);

    await service.getSchoolGradesOverview({ levelId: 'level-1' }, 'admin-1');

    // El filtro de nivel debe aplicarse con andWhere (no where, que resetearía condiciones previas)
    expect(qb.andWhere).toHaveBeenCalledWith('level.id = :levelId', { levelId: 'level-1' });
    // Y el filtro de isActive debe seguir presente tras aplicar el filtro de nivel
    expect(qb.andWhere).toHaveBeenCalledWith('(studentUser.id IS NULL OR studentUser.isActive = true)');
    // where() nunca debe usarse aquí, ya que resetearía todas las condiciones ya añadidas
    expect(qb.where).not.toHaveBeenCalled();
  });
});
