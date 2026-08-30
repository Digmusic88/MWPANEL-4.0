import { RubricsService } from './rubrics.service';

describe('RubricsService real academic context', () => {
  it('loads competencies from the teacher educational levels instead of examples', async () => {
    const service = Object.create(RubricsService.prototype) as any;
    service.subjectAssignmentsRepository = {
      find: jest.fn().mockResolvedValue([
        {
          subject: {
            course: { cycle: { educationalLevel: { id: 'level-primary' } } },
          },
        },
      ]),
    };
    service.competenciesRepository = {
      find: jest.fn().mockResolvedValue([
        { id: 'real-uuid', code: 'CCL', name: 'Competencia real' },
      ]),
    };

    const result = await service.getAvailableCompetencies('teacher-id');

    expect(result).toEqual([
      { id: 'real-uuid', code: 'CCL', name: 'Competencia real' },
    ]);
    expect(service.competenciesRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { educationalLevel: { id: expect.anything() } },
      }),
    );
  });

  it('uses the real activity, subject and teacher in family notifications', async () => {
    const service = Object.create(RubricsService.prototype) as any;
    service.logger = { warn: jest.fn() };
    service.gradeNotificationsService = {
      notifyRubricAssessment: jest.fn().mockResolvedValue(undefined),
    };
    const assessment = {
      id: 'assessment-id',
      totalScore: 75,
      maxPossibleScore: 100,
      percentage: 75,
      comments: 'Buen trabajo',
      student: {
        id: 'student-id',
        user: { profile: { firstName: 'Alumna', lastName: 'Real' } },
      },
      activityAssessment: {
        activity: {
          name: 'Problemas de fracciones',
          teacher: { user: { profile: { firstName: 'Marta', lastName: 'López' } } },
          subjectAssignment: { subject: { name: 'Matemáticas' } },
        },
      },
    };
    const rubric = {
      name: 'Resolución de problemas',
      criteria: [{ id: 'criterion-id', name: 'Procedimiento', weight: 100 }],
      levels: [{ id: 'level-id', name: 'Logrado' }],
    };

    await service.sendRubricNotificationToFamilies(assessment, rubric, [
      { criterionId: 'criterion-id', levelId: 'level-id', score: 3 },
    ]);

    expect(service.gradeNotificationsService.notifyRubricAssessment).toHaveBeenCalledWith(
      expect.objectContaining({
        subjectName: 'Matemáticas',
        activityName: 'Problemas de fracciones',
        teacherName: 'Marta López',
        isPassing: true,
      }),
    );
  });

  it('does not send a notification with invented generic context', async () => {
    const service = Object.create(RubricsService.prototype) as any;
    service.logger = { warn: jest.fn() };
    service.gradeNotificationsService = {
      notifyRubricAssessment: jest.fn(),
    };

    await service.sendRubricNotificationToFamilies(
      {
        id: 'assessment-id',
        percentage: 80,
        student: { id: 'student-id', user: { profile: {} } },
      },
      { name: 'Rúbrica', criteria: [], levels: [] },
      [],
    );

    expect(service.gradeNotificationsService.notifyRubricAssessment).not.toHaveBeenCalled();
    expect(service.logger.warn).toHaveBeenCalled();
  });
});
