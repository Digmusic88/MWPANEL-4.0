import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AcademicRecordsSyncService } from '../academic-records/services/academic-records-sync.service';
import { Competency } from '../competencies/entities/competency.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Student } from '../students/entities/student.entity';
import { Subject } from '../students/entities/subject.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { CompetencyEvaluation } from './entities/competency-evaluation.entity';
import { EvaluationPeriod } from './entities/evaluation-period.entity';
import { Evaluation, EvaluationStatus } from './entities/evaluation.entity';
import { RadarEvaluation } from './entities/radar-evaluation.entity';
import { EvaluationsService } from './evaluations.service';
import { EvaluationGovernanceService } from './services/evaluation-governance.service';

const repository = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn(value => value),
  save: jest.fn(async value => value),
  delete: jest.fn(),
  manager: { transaction: jest.fn(), query: jest.fn() },
});

describe('EvaluationsService', () => {
  let service: EvaluationsService;
  let evaluations: ReturnType<typeof repository>;
  let competencyEvaluations: ReturnType<typeof repository>;
  let periods: ReturnType<typeof repository>;
  let radars: ReturnType<typeof repository>;
  let students: ReturnType<typeof repository>;
  let teachers: ReturnType<typeof repository>;
  let subjects: ReturnType<typeof repository>;
  let years: ReturnType<typeof repository>;
  let competencies: ReturnType<typeof repository>;
  let sync: { syncByPeriodClose: jest.Mock };

  beforeEach(async () => {
    evaluations = repository();
    competencyEvaluations = repository();
    periods = repository();
    radars = repository();
    students = repository();
    teachers = repository();
    subjects = repository();
    years = repository();
    competencies = repository();
    sync = { syncByPeriodClose: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EvaluationsService,
        { provide: getRepositoryToken(Evaluation), useValue: evaluations },
        {
          provide: getRepositoryToken(CompetencyEvaluation),
          useValue: competencyEvaluations,
        },
        { provide: getRepositoryToken(EvaluationPeriod), useValue: periods },
        { provide: getRepositoryToken(RadarEvaluation), useValue: radars },
        { provide: getRepositoryToken(Student), useValue: students },
        { provide: getRepositoryToken(Teacher), useValue: teachers },
        { provide: getRepositoryToken(Subject), useValue: subjects },
        { provide: getRepositoryToken(AcademicYear), useValue: years },
        { provide: getRepositoryToken(Competency), useValue: competencies },
        { provide: AcademicRecordsSyncService, useValue: sync },
        {
          provide: EvaluationGovernanceService,
          useValue: {
            assertPeriodWritable: jest.fn().mockResolvedValue(undefined),
            appendAudit: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();
    service = module.get(EvaluationsService);
  });

  it('devuelve las evaluaciones del alumno sin exigir una consulta previa redundante', async () => {
    evaluations.find.mockResolvedValue([{ id: 'e1' }]);
    await expect(service.findByStudent('s1')).resolves.toEqual([{ id: 'e1' }]);
    expect(evaluations.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { student: { id: 's1' } },
      })
    );
  });

  it('lista por defecto solo periodos del curso actual no archivado', async () => {
    periods.find.mockResolvedValue([]);
    await service.getAllPeriods();
    expect(periods.find).toHaveBeenCalledWith({
      where: {
        academicYear: { isCurrent: true, isArchived: false },
      },
      relations: ['academicYear'],
      order: { startDate: 'ASC' },
    });
  });

  it('permite consultar periodos históricos con un año explícito', async () => {
    periods.find.mockResolvedValue([]);
    await service.getAllPeriods('year-history');
    expect(periods.find).toHaveBeenCalledWith({
      where: { academicYear: { id: 'year-history' } },
      relations: ['academicYear'],
      order: { startDate: 'ASC' },
    });
  });

  it('crea una evaluación ligada al curso del periodo y promedia solo competencias activas', async () => {
    const student = { id: 's1' };
    const teacher = { id: 't1' };
    const subject = { id: 'su1' };
    const period = { id: 'p1', academicYear: { id: 'ay-2026' } };
    students.findOne.mockResolvedValue(student);
    teachers.findOne.mockResolvedValue(teacher);
    subjects.findOne.mockResolvedValue(subject);
    periods.findOne.mockResolvedValue(period);
    competencies.findOne
      .mockResolvedValueOnce({ id: 'c1' })
      .mockResolvedValueOnce({ id: 'c2' });
    evaluations.save.mockImplementation(async (value: any) => ({
      id: 'e1',
      ...value,
    }));
    evaluations.findOne.mockResolvedValue({ id: 'e1', overallScore: 4 });

    const result = await service.create({
      studentId: 's1',
      teacherId: 't1',
      subjectId: 'su1',
      periodId: 'p1',
      competencyEvaluations: [
        { competencyId: 'c1', score: 4 },
        { competencyId: 'c2', score: 1, isActive: false },
      ],
    });

    expect(result.overallScore).toBe(4);
    expect(periods.findOne).toHaveBeenCalledWith({
      where: { id: 'p1' },
      relations: ['academicYear'],
    });
    expect(evaluations.create).toHaveBeenCalledWith(
      expect.objectContaining({ academicYearId: 'ay-2026' })
    );
  });

  it('no persiste nada si alguna competencia no existe', async () => {
    students.findOne.mockResolvedValue({ id: 's1' });
    teachers.findOne.mockResolvedValue({ id: 't1' });
    subjects.findOne.mockResolvedValue({ id: 'su1' });
    periods.findOne.mockResolvedValue({
      id: 'p1',
      academicYear: { id: 'ay1' },
    });
    competencies.findOne.mockResolvedValue(null);

    await expect(
      service.create({
        studentId: 's1',
        teacherId: 't1',
        subjectId: 'su1',
        periodId: 'p1',
        competencyEvaluations: [{ competencyId: 'missing', score: 3 }],
      })
    ).rejects.toThrow(NotFoundException);
    expect(evaluations.save).not.toHaveBeenCalled();
  });

  it('genera un radar con cero estable cuando no hay competencias activas', async () => {
    evaluations.find.mockResolvedValue([
      { competencyEvaluations: [{ isActive: false }] },
    ]);
    students.findOne.mockResolvedValue({ id: 's1' });
    periods.findOne.mockResolvedValue({ id: 'p1' });
    radars.save.mockImplementation(async (value: any) => value);

    const radar = await service.generateRadarChart('s1', 'p1');
    expect(radar.data.overallScore).toBe(0);
    expect(Number.isFinite(radar.data.overallScore)).toBe(true);
  });

  it('sincroniza el expediente al cerrar un periodo activo', async () => {
    const period = { id: 'p1', isActive: true };
    periods.findOne.mockResolvedValue(period);
    periods.save.mockImplementation(async (value: any) => value);
    await service.updatePeriod('p1', {
      isActive: false,
      reason: 'Cierre de prueba',
    });
    await Promise.resolve();
    expect(sync.syncByPeriodClose).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1', isActive: false })
    );
  });

  it('el cierre sigue funcionando aunque falle la sincronización del expediente', async () => {
    periods.findOne.mockResolvedValue({ id: 'p1', isActive: true });
    periods.save.mockImplementation(async (value: any) => value);
    sync.syncByPeriodClose.mockRejectedValue(
      new Error('expediente no disponible')
    );
    await expect(
      service.updatePeriod('p1', {
        isActive: false,
        reason: 'Cierre de prueba',
      })
    ).resolves.toEqual(expect.objectContaining({ isActive: false }));
  });

  it('impide que un profesor borre evaluaciones ajenas', async () => {
    evaluations.findOne.mockResolvedValue({
      id: 'e1',
      teacher: { id: 't1' },
      period: { id: 'p1' },
    });
    await expect(
      service.remove('e1', {
        role: 'teacher',
        teacherId: 't2',
        changeReason: 'Intento de borrado de prueba',
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('informa cuando no existe un periodo activo', async () => {
    periods.findOne.mockResolvedValue(null);
    await expect(service.getActivePeriod()).rejects.toThrow(NotFoundException);
  });
});
