import { BadRequestException } from '@nestjs/common';
import { LearningSituationsService } from './learning-situations.service';

describe('LearningSituationsService assessments', () => {
  const assessmentRepository: any = {
    find: jest.fn(),
    create: jest.fn((value) => ({ ...value })),
    save: jest.fn(async (value) => value),
  };
  const studentRepository: any = { findOne: jest.fn() };
  const service = new LearningSituationsService(
    {} as any,
    assessmentRepository,
    {} as any,
    {} as any,
    studentRepository,
  );
  const situation: any = {
    id: 'situation-1',
    classGroupId: 'class-1',
    specificCompetencies: [{ id: 'competency-1' }],
  };
  const dto: any = {
    studentId: 'student-1',
    assessmentDate: '2026-06-15',
    overallScore: 7.5,
    competencyScores: [{ specificCompetencyId: 'competency-1', score: 3, observation: 'Buen trabajo' }],
    generalObservations: 'Progresa adecuadamente',
    strengths: ['Autonomía'],
    deliveredProducts: ['Informe'],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(service, 'findOne').mockResolvedValue(situation);
    studentRepository.findOne.mockResolvedValue({ id: 'student-1' });
    assessmentRepository.find.mockResolvedValue([]);
  });

  it('persiste un registro real por competencia con nivel LOMLOE', async () => {
    const result = await service.createAssessment('situation-1', dto, 'teacher-user');

    expect(service.findOne).toHaveBeenCalledWith('situation-1', 'teacher-user');
    expect(studentRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'student-1', classGroups: { id: 'class-1' } },
    }));
    expect(assessmentRepository.save).toHaveBeenCalledWith([
      expect.objectContaining({
        specificCompetencyId: 'competency-1',
        evaluatorId: 'teacher-user',
        overallScore: 7.5,
        generalObservations: 'Progresa adecuadamente',
        performanceLevel: 'ACHIEVED',
        evidences: 'Informe',
      }),
    ]);
    expect(result).toHaveLength(1);
  });

  it('rechaza competencias que no pertenecen a la situación', async () => {
    await expect(service.createAssessment('situation-1', {
      ...dto,
      competencyScores: [{ specificCompetencyId: 'competency-other', score: 2 }],
    }, 'teacher-user')).rejects.toBeInstanceOf(BadRequestException);
    expect(assessmentRepository.save).not.toHaveBeenCalled();
  });
});
