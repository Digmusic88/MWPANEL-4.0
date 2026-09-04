import { SchedulesController } from './schedules.controller';

describe('SchedulesController current-user identity', () => {
  it('consulta el horario docente mediante el subject JWT', async () => {
    const schedulesService: any = {
      findScheduleSessionsByTeacherUser: jest.fn().mockResolvedValue([]),
    };
    const controller = new SchedulesController(
      schedulesService,
      {} as any,
      {} as any,
      {} as any
    );

    await controller.findCurrentTeacherSchedule({
      user: { sub: 'user-1', id: 'legacy-id' },
    });

    expect(
      schedulesService.findScheduleSessionsByTeacherUser
    ).toHaveBeenCalledWith('user-1');
  });

  it('consulta horario y horas del alumno mediante el subject JWT', async () => {
    const schedulesService: any = {
      findScheduleSessionsForStudent: jest.fn().mockResolvedValue([]),
      getWeeklyHoursForUser: jest.fn().mockResolvedValue([]),
    };
    const academicScheduleQuery: any = {
      filterCurrentStudentScheduleSessions: jest.fn().mockResolvedValue([]),
    };
    const controller = new SchedulesController(
      schedulesService,
      {} as any,
      {} as any,
      academicScheduleQuery
    );
    const request = { user: { sub: 'student-user-1' } };

    await controller.findCurrentStudentSchedule(request);
    await controller.getCurrentStudentWeeklyHours('year-1', request);

    expect(
      schedulesService.findScheduleSessionsForStudent
    ).toHaveBeenCalledWith('student-user-1');
    expect(
      academicScheduleQuery.filterCurrentStudentScheduleSessions
    ).toHaveBeenCalledWith('student-user-1', []);
    expect(schedulesService.getWeeklyHoursForUser).toHaveBeenCalledWith(
      'student-user-1',
      'year-1'
    );
  });
});
