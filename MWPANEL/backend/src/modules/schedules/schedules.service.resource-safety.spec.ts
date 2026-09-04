import { ConflictException } from '@nestjs/common';
import { ClassroomType } from '../students/entities/classroom.entity';
import { SchedulesService } from './schedules.service';

describe('SchedulesService schedule resource safety', () => {
  let classroom: any;
  let timeSlot: any;
  let educationalLevel: any;
  let classroomRepository: any;
  let timeSlotRepository: any;
  let scheduleSessionRepository: any;
  let educationalLevelRepository: any;
  let overlapQueryBuilder: any;
  let service: SchedulesService;

  beforeEach(() => {
    educationalLevel = { id: 'level-1', code: 'PRI' };
    classroom = {
      id: 'classroom-1',
      name: 'Aula 1',
      code: 'A1',
      isActive: true,
      preferredEducationalLevel: educationalLevel,
    };
    timeSlot = {
      id: 'slot-1',
      name: 'Primera hora',
      startTime: '09:00:00',
      endTime: '10:00:00',
      order: 1,
      isBreak: false,
      isActive: true,
      educationalLevel,
    };

    overlapQueryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    classroomRepository = {
      findOne: jest.fn(async ({ where }: any) =>
        where?.id ? classroom : null
      ),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn(async (value: any) => value),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    timeSlotRepository = {
      findOne: jest.fn(async ({ where }: any) => (where?.id ? timeSlot : null)),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn(async (value: any) => value),
      remove: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn().mockReturnValue(overlapQueryBuilder),
    };
    scheduleSessionRepository = {
      count: jest.fn().mockResolvedValue(0),
    };
    educationalLevelRepository = {
      findOne: jest.fn().mockResolvedValue(educationalLevel),
    };

    service = new SchedulesService(
      classroomRepository,
      timeSlotRepository,
      scheduleSessionRepository,
      {} as any,
      educationalLevelRepository,
      {} as any,
      {} as any,
      {} as any
    );
  });

  async function expectResourceInUse(
    invoke: () => Promise<unknown>,
    expected: { resourceType: 'classroom' | 'timeSlot'; sessionCount: number }
  ): Promise<void> {
    let thrown: unknown;
    try {
      await invoke();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ConflictException);
    const exception = thrown as ConflictException;
    expect(exception.getStatus()).toBe(409);
    expect(exception.getResponse()).toEqual(
      expect.objectContaining({
        statusCode: 409,
        code: 'SCHEDULE_RESOURCE_IN_USE',
        canonicalRoute: '/admin/academic-organization',
        resourceType: expected.resourceType,
        sessionCount: expected.sessionCount,
        message: expect.stringContaining(String(expected.sessionCount)),
      })
    );
  }

  describe('recursos usados', () => {
    it.each([
      ['startTime', { startTime: '09:15' }],
      ['endTime', { endTime: '10:15' }],
    ] as const)(
      'bloquea cambiar %s de una franja usada',
      async (_field, update) => {
        scheduleSessionRepository.count.mockResolvedValue(3);

        await expectResourceInUse(
          () => service.updateTimeSlot('slot-1', update),
          { resourceType: 'timeSlot', sessionCount: 3 }
        );

        expect(scheduleSessionRepository.count).toHaveBeenCalledWith({
          where: { timeSlot: { id: 'slot-1' } },
        });
        expect(timeSlotRepository.save).not.toHaveBeenCalled();
        expect(timeSlotRepository.createQueryBuilder).not.toHaveBeenCalled();
      }
    );

    it('bloquea desactivar una franja usada', async () => {
      scheduleSessionRepository.count.mockResolvedValue(2);

      await expectResourceInUse(
        () => service.updateTimeSlot('slot-1', { isActive: false }),
        { resourceType: 'timeSlot', sessionCount: 2 }
      );

      expect(timeSlotRepository.save).not.toHaveBeenCalled();
    });

    it('bloquea borrar físicamente una franja usada, incluso si la sesión no está activa', async () => {
      scheduleSessionRepository.count.mockResolvedValue(4);

      await expectResourceInUse(() => service.removeTimeSlot('slot-1'), {
        resourceType: 'timeSlot',
        sessionCount: 4,
      });

      expect(scheduleSessionRepository.count).toHaveBeenCalledWith({
        where: { timeSlot: { id: 'slot-1' } },
      });
      expect(timeSlotRepository.remove).not.toHaveBeenCalled();
    });

    it('bloquea desactivar un aula usada', async () => {
      scheduleSessionRepository.count.mockResolvedValue(5);

      await expectResourceInUse(
        () => service.updateClassroom('classroom-1', { isActive: false }),
        { resourceType: 'classroom', sessionCount: 5 }
      );

      expect(scheduleSessionRepository.count).toHaveBeenCalledWith({
        where: { classroom: { id: 'classroom-1' } },
      });
      expect(classroomRepository.save).not.toHaveBeenCalled();
    });

    it('bloquea borrar físicamente un aula usada, incluso si la sesión no está activa', async () => {
      scheduleSessionRepository.count.mockResolvedValue(6);

      await expectResourceInUse(() => service.removeClassroom('classroom-1'), {
        resourceType: 'classroom',
        sessionCount: 6,
      });

      expect(scheduleSessionRepository.count).toHaveBeenCalledWith({
        where: { classroom: { id: 'classroom-1' } },
      });
      expect(classroomRepository.remove).not.toHaveBeenCalled();
    });

    it('permite renombrar recursos usados porque no altera el horario', async () => {
      scheduleSessionRepository.count.mockResolvedValue(8);

      await expect(
        service.updateClassroom('classroom-1', { name: 'Aula Norte' })
      ).resolves.toEqual(expect.objectContaining({ name: 'Aula Norte' }));
      await expect(
        service.updateTimeSlot('slot-1', { name: 'Primera sesión' })
      ).resolves.toEqual(expect.objectContaining({ name: 'Primera sesión' }));

      expect(scheduleSessionRepository.count).not.toHaveBeenCalled();
      expect(classroomRepository.save).toHaveBeenCalledTimes(1);
      expect(timeSlotRepository.save).toHaveBeenCalledTimes(1);
    });

    it('no interpreta HH:MM y HH:MM:SS equivalentes como cambio de intervalo', async () => {
      scheduleSessionRepository.count.mockResolvedValue(8);

      await expect(
        service.updateTimeSlot('slot-1', {
          startTime: '09:00',
          endTime: '10:00',
        })
      ).resolves.toEqual(
        expect.objectContaining({
          startTime: '09:00',
          endTime: '10:00',
        })
      );

      expect(scheduleSessionRepository.count).not.toHaveBeenCalled();
      expect(timeSlotRepository.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('recursos sin sesiones', () => {
    it('permite cambiar el intervalo y desactivar una franja no usada', async () => {
      await expect(
        service.updateTimeSlot('slot-1', { startTime: '09:15' })
      ).resolves.toEqual(expect.objectContaining({ startTime: '09:15' }));

      timeSlot.startTime = '09:00:00';
      await expect(
        service.updateTimeSlot('slot-1', { isActive: false })
      ).resolves.toEqual(expect.objectContaining({ isActive: false }));

      expect(scheduleSessionRepository.count).toHaveBeenCalledTimes(2);
      expect(timeSlotRepository.save).toHaveBeenCalledTimes(2);
    });

    it('permite desactivar un aula no usada', async () => {
      await expect(
        service.updateClassroom('classroom-1', { isActive: false })
      ).resolves.toEqual(expect.objectContaining({ isActive: false }));

      expect(scheduleSessionRepository.count).toHaveBeenCalledTimes(1);
      expect(classroomRepository.save).toHaveBeenCalledTimes(1);
    });

    it('permite borrar recursos que nunca han sido usados', async () => {
      await expect(
        service.removeClassroom('classroom-1')
      ).resolves.toBeUndefined();
      await expect(service.removeTimeSlot('slot-1')).resolves.toBeUndefined();

      expect(classroomRepository.remove).toHaveBeenCalledWith(classroom);
      expect(timeSlotRepository.remove).toHaveBeenCalledWith(timeSlot);
    });
  });

  describe('altas seguras', () => {
    it('mantiene la creación de aulas', async () => {
      const dto = {
        name: 'Aula 2',
        code: 'A2',
        capacity: 25,
        type: ClassroomType.REGULAR,
        preferredEducationalLevelId: 'level-1',
      };

      await expect(service.createClassroom(dto)).resolves.toEqual(
        expect.objectContaining({
          name: 'Aula 2',
          code: 'A2',
          preferredEducationalLevel: educationalLevel,
        })
      );

      expect(classroomRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Aula 2',
          code: 'A2',
        })
      );
      expect(classroomRepository.save).toHaveBeenCalledTimes(1);
    });

    it('mantiene la creación de franjas si no se solapan', async () => {
      const dto = {
        name: 'Segunda hora',
        startTime: '10:00',
        endTime: '11:00',
        order: 2,
        educationalLevelId: 'level-1',
      };

      await expect(service.createTimeSlot(dto)).resolves.toEqual(
        expect.objectContaining({
          name: 'Segunda hora',
          startTime: '10:00',
          endTime: '11:00',
          educationalLevel,
        })
      );

      expect(overlapQueryBuilder.getOne).toHaveBeenCalledTimes(1);
      expect(timeSlotRepository.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('duración académica canónica', () => {
    it('calcula las horas semanales desde la sesión y no desde el ancla legacy', async () => {
      jest.spyOn(service, 'getStudentScheduleSlots').mockResolvedValue([
        {
          startTime: '09:00:00',
          endTime: '09:40:00',
          timeSlot: { ...timeSlot, startTime: '09:00:00', endTime: '10:00:00' },
          subjectAssignment: {
            subject: { id: 'subject-1', name: 'Matemáticas' },
          },
        },
        {
          startTime: '10:05:00',
          endTime: '10:50:00',
          timeSlot: null,
          subjectAssignment: {
            subject: { id: 'subject-1', name: 'Matemáticas' },
          },
        },
      ] as any);

      await expect(
        service.getStudentWeeklyHours('student-1', 'year-1')
      ).resolves.toEqual({
        academicYearId: 'year-1',
        totalHours: 1.4,
        subjects: [
          {
            subjectId: 'subject-1',
            subjectName: 'Matemáticas',
            weeklyHours: 1.4,
            sessionCount: 2,
          },
        ],
      });
    });
  });
});
