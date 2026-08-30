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

describe('GradesService', () => {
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

  it('se construye con todas las fuentes de calificaciones actuales', () => {
    expect(service).toBeDefined();
  });

  it('expone simultáneamente la nota original, centro 0-100 y LOMLOE 0-10', () => {
    const detail = (service as any).getRecentGradeDetails([
      {
        id: 'submission-1',
        isGraded: true,
        finalGrade: 15,
        gradedAt: new Date('2026-06-01T10:00:00Z'),
        task: {
          title: 'Trabajo sobre fracciones',
          maxPoints: 20,
          createdAt: new Date('2026-05-01T10:00:00Z'),
          subjectAssignment: { subject: { id: 'subject-1', name: 'Matemáticas', code: 'MAT' } },
        },
      },
    ], [], [], [])[0];

    expect(detail).toEqual(expect.objectContaining({
      grade: 15,
      maxGrade: 20,
      centerGrade: 75,
      lomloeGrade: 7.5,
    }));
  });

  it('conserva una actividad calificada con cero en el detalle reciente', () => {
    const detail = (service as any).getRecentGradeDetails([], [{
      id: 'assessment-zero',
      value: '0',
      assessedAt: new Date('2026-06-01T10:00:00Z'),
      activity: {
        name: 'Actividad',
        valuationType: 'score',
        maxScore: 20,
        subjectAssignment: { subject: { id: 'subject-1', name: 'Matemáticas', code: 'MAT' } },
      },
    }], [], [])[0];

    expect(detail).toEqual(expect.objectContaining({
      grade: 0,
      maxGrade: 20,
      centerGrade: 0,
      lomloeGrade: 0,
    }));
  });

  it('calcula Test Yourself con la escala original de cada examen', () => {
    const twentyPoint = Object.assign(new ExamGrade(), {
      numericGrade: 15,
      gradeScale: '20',
      task: { maxPoints: 20 },
    });
    const hundredPoint = Object.assign(new ExamGrade(), {
      numericGrade: 50,
      gradeScale: '100',
      task: { maxPoints: 100 },
    });

    expect((service as any).calculateExamAverage([twentyPoint, hundredPoint])).toBe(62.5);
  });

  it('muestra la escala original de Test Yourself en el detalle reciente', () => {
    const exam = Object.assign(new ExamGrade(), {
      id: 'exam-1',
      numericGrade: 15,
      gradeScale: '20',
      gradedAt: new Date('2026-06-01T10:00:00Z'),
      task: {
        title: 'Prueba',
        maxPoints: 20,
        subjectAssignment: { subject: { id: 'subject-1', name: 'Matemáticas', code: 'MAT' } },
      },
    });
    const detail = (service as any).getRecentGradeDetails([], [], [], [exam])[0];
    expect(detail).toEqual(expect.objectContaining({
      grade: 15,
      maxGrade: 20,
      centerGrade: 75,
      lomloeGrade: 7.5,
    }));
  });

  it('el resumen escolar conserva ceros, distingue ausencia y deduplica alumnado', async () => {
    const students = {
      zero: { id: 'student-zero' },
      missing: { id: 'student-missing' },
      hundred: { id: 'student-hundred' },
    };
    const queryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'class-1', name: 'Grupo 1', students: [students.zero, students.missing] },
        { id: 'class-2', name: 'Grupo 2', students: [students.zero, students.hundred] },
      ]),
    };
    repository.createQueryBuilder.mockReturnValue(queryBuilder);
    jest.spyOn(service, 'getStudentGrades').mockImplementation(async studentId => ({
      summary: {
        overallAverage: studentId === 'student-zero' ? 0 : studentId === 'student-hundred' ? 100 : null,
      },
    } as any));

    const result = await service.getSchoolGradesOverview({}, 'admin-user');

    expect(result.overview[0]).toEqual(expect.objectContaining({
      classAverage: 0,
      passingRate: 0,
      gradedStudents: 1,
    }));
    expect(result.overview[1]).toEqual(expect.objectContaining({
      classAverage: 50,
      passingRate: 50,
      gradedStudents: 2,
    }));
    expect(result.totals).toEqual(expect.objectContaining({
      totalStudents: 3,
      gradedStudents: 2,
      schoolAverage: 50,
    }));
    expect(service.getStudentGrades).toHaveBeenCalledTimes(3);
  });

  it('incluye el cero en estadísticas de clase y separa la ausencia de datos', () => {
    const calculate = (service as any).calculateClassStatistics.bind(service);

    expect(calculate([
      { grades: { overallAverage: 0 } },
      { grades: { overallAverage: null } },
      { grades: { overallAverage: 100 } },
    ])).toEqual(expect.objectContaining({
      classAverage: 50,
      highestGrade: 100,
      lowestGrade: 0,
      passingRate: 50,
      gradedStudents: 2,
    }));

    expect(calculate([{ grades: { overallAverage: null } }])).toEqual({
      classAverage: null,
      highestGrade: null,
      lowestGrade: null,
      passingRate: null,
      gradedStudents: 0,
    });
  });

  it('imprime una media global cero como dato real en el PDF', () => {
    const text = jest.fn().mockReturnThis();
    const doc = {
      page: { width: 600 },
      fill: jest.fn().mockReturnThis(),
      rect: jest.fn().mockReturnThis(),
      fontSize: jest.fn().mockReturnThis(),
      font: jest.fn().mockReturnThis(),
      text,
    };
    (service as any).addSummarySection(doc, {
      overallAverage: 0,
      totalSubjects: 1,
      totalGradedItems: 1,
      totalPendingTasks: 0,
    }, { success: '#0f0', lightGray: '#eee', primary: '#080', text: '#000' }, 50);

    expect(text).toHaveBeenCalledWith('0.00', 70, 135);
    expect(text).not.toHaveBeenCalledWith('N/A', expect.anything(), expect.anything());
  });
});
