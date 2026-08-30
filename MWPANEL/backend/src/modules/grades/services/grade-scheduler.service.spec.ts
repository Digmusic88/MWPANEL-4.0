import { GradeSchedulerService } from './grade-scheduler.service';

describe('GradeSchedulerService source synchronization', () => {
  it('marca para recálculo los alumnos con evidencias recientes reales', async () => {
    const updateBuilder: any = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 2 }),
    };
    const centralizedRepo: any = {
      query: jest.fn().mockResolvedValue([
        { studentId: 'student-1' },
        { studentId: 'student-2' },
      ]),
      createQueryBuilder: jest.fn().mockReturnValue(updateBuilder),
    };
    const service = new GradeSchedulerService(
      centralizedRepo,
      {} as any,
      {} as any,
      {} as any,
    );

    await service.performDataSynchronization();

    expect(centralizedRepo.query).toHaveBeenCalledWith(
      expect.stringContaining('FROM task_submissions'),
      [expect.any(Date)],
    );
    expect(updateBuilder.where).toHaveBeenCalledWith(
      'studentId IN (:...studentIds)',
      { studentIds: ['student-1', 'student-2'] },
    );
    expect(updateBuilder.execute).toHaveBeenCalled();
  });
});
