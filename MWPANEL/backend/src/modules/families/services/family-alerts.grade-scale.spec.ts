import { FamilyAlertsService } from './family-alerts.service';

describe('FamilyAlertsService - alertas de notas en escalas variables', () => {
  it('normaliza cada nota usando el máximo fijado por el profesor', async () => {
    const service = Object.create(FamilyAlertsService.prototype) as any;
    service.taskSubmissionsRepository = {
      find: jest.fn().mockResolvedValue([
        { finalGrade: 15, task: { id: 't-15', title: 'Quince de veinte', maxPoints: 20 } },
        { finalGrade: 10, task: { id: 't-10', title: 'Diez de veinte', maxPoints: 20 } },
        { finalGrade: 45, task: { id: 't-45', title: 'Cuarenta y cinco', maxPoints: 100 } },
        { finalGrade: 55, task: { id: 't-rubric', title: 'Rúbrica', maxPoints: 10, rubricId: 'rubric-1' } },
      ]),
    };
    service.findExistingAlert = jest.fn().mockResolvedValue(null);
    service.createAlert = jest.fn().mockResolvedValue(undefined);

    await service.checkLowTaskGrades('family-1', {
      id: 'student-1',
      user: { profile: { firstName: 'Alumno' } },
    });

    expect(service.createAlert).toHaveBeenCalledTimes(3);
    const percentages = service.createAlert.mock.calls.map(([alert]) => alert.metadata.grade);
    expect(percentages).toEqual([50, 45, 55]);
    expect(service.taskSubmissionsRepository.find.mock.calls[0][0].where)
      .not.toHaveProperty('finalGrade');
  });

  it('ignora registros cuya escala no sea válida', async () => {
    const service = Object.create(FamilyAlertsService.prototype) as any;
    service.taskSubmissionsRepository = {
      find: jest.fn().mockResolvedValue([
        { finalGrade: 5, task: { id: 'bad', title: 'Sin escala', maxPoints: 0 } },
      ]),
    };
    service.findExistingAlert = jest.fn();
    service.createAlert = jest.fn();

    await service.checkLowTaskGrades('family-1', {
      id: 'student-1',
      user: { profile: { firstName: 'Alumno' } },
    });

    expect(service.createAlert).not.toHaveBeenCalled();
  });
});
