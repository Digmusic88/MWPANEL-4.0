import { TasksService } from './tasks.service';
import { TaskRecurrenceFrequency } from './entities';

describe('TasksService — cálculo de ocurrencias recurrentes', () => {
  const service = Object.create(TasksService.prototype) as any;
  const dates = (start: string, end: string, freq: TaskRecurrenceFrequency) =>
    service.computeRecurrenceOccurrences(new Date(start), new Date(end), freq)
      .map((d: Date) => d.toISOString().slice(0, 10));

  it('daily_weekdays: solo genera de lunes a viernes', () => {
    // 2026-01-05 es lunes; 2026-01-11 es domingo
    expect(dates('2026-01-05T09:00:00Z', '2026-01-11T09:00:00Z', TaskRecurrenceFrequency.DAILY_WEEKDAYS))
      .toEqual(['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09']);
  });

  it('weekly: mismo día de la semana cada 7 días', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-26T09:00:00Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });

  it('biweekly: mismo día de la semana cada 14 días', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-02-16T09:00:00Z', TaskRecurrenceFrequency.BIWEEKLY))
      .toEqual(['2026-01-05', '2026-01-19', '2026-02-02', '2026-02-16']);
  });

  it('monthly: mismo día del mes cada mes', () => {
    expect(dates('2026-01-15T09:00:00Z', '2026-04-15T09:00:00Z', TaskRecurrenceFrequency.MONTHLY))
      .toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15']);
  });

  it('monthly: si el mes es más corto, usa el último día de ese mes (clamping)', () => {
    // 31 de enero → 28 de febrero (2026 no es bisiesto) → 31 de marzo (vuelve al día 31, no se queda "atascado" en 28)
    expect(dates('2026-01-31T09:00:00Z', '2026-03-31T09:00:00Z', TaskRecurrenceFrequency.MONTHLY))
      .toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('un rango sin ninguna ocurrencia válida devuelve array vacío', () => {
    // start después de end
    expect(dates('2026-02-01T09:00:00Z', '2026-01-01T09:00:00Z', TaskRecurrenceFrequency.WEEKLY)).toEqual([]);
  });

  it('start === end genera exactamente una ocurrencia', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-05T23:59:00Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05']);
  });

  // Regresión: "Repetir hasta" en el frontend sin showTime serializaba a medianoche
  // local del día elegido, y como el cursor arrastra la hora del assignedDate (casi
  // siempre posterior a medianoche), el último día quedaba excluido de la serie.
  // El fix del frontend usa dayjs(...).endOf('day') para incluir todo el día elegido.
  it('con end de fin de día (fix del frontend), incluye el último día elegido', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-26T23:59:59.999Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });

  it('con end a medianoche (comportamiento antiguo del frontend, bug), EXCLUYE el último día elegido', () => {
    expect(dates('2026-01-05T09:00:00Z', '2026-01-26T00:00:00Z', TaskRecurrenceFrequency.WEEKLY))
      .toEqual(['2026-01-05', '2026-01-12', '2026-01-19']);
  });
});

describe('TasksService — createRecurringTaskSeries', () => {
  const buildService = () => {
    const service = Object.create(TasksService.prototype) as any;
    const createdTasks: any[] = [];
    let nextId = 0;
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }) };
    service.recurrenceSeriesRepository = {
      create: jest.fn((data: any) => ({ id: 'series-1', ...data })),
      save: jest.fn(async (entity: any) => entity),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service.tasksRepository = { update: jest.fn().mockResolvedValue(undefined) };
    service.logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    service.create = jest.fn(async (dto: any) => {
      const id = `task-${++nextId}`;
      const task = { id, ...dto };
      createdTasks.push(task);
      return task;
    });
    service.remove = jest.fn(async (id: string) => {
      const idx = createdTasks.findIndex((t) => t.id === id);
      if (idx >= 0) createdTasks.splice(idx, 1);
    });
    service.findOne = jest.fn(async (id: string) => createdTasks.find((t) => t.id === id));
    return { service, createdTasks };
  };

  const baseDto = {
    title: 'Lectura diaria',
    taskType: 'homework',
    subjectAssignmentId: 'sa-1',
    valuationType: 'score',
    assignedDate: '2026-01-05T09:00:00Z', // lunes
    dueDate: '2026-01-06T09:00:00Z', // 1 día después
    frequency: TaskRecurrenceFrequency.WEEKLY,
    endDate: '2026-01-26T09:00:00Z',
  } as any;

  it('genera una tarea por ocurrencia reutilizando create(), conservando el offset dueDate-assignedDate', async () => {
    const { service, createdTasks } = buildService();

    const result = await service.createRecurringTaskSeries(baseDto, 'user-1');

    expect(result).toHaveLength(4); // 5, 12, 19, 26 de enero
    expect(service.create).toHaveBeenCalledTimes(4);
    expect(createdTasks[0].assignedDate).toBe('2026-01-05T09:00:00.000Z');
    expect(createdTasks[0].dueDate).toBe('2026-01-06T09:00:00.000Z');
    expect(createdTasks[3].assignedDate).toBe('2026-01-26T09:00:00.000Z');
    expect(createdTasks[3].dueDate).toBe('2026-01-27T09:00:00.000Z');
    expect(service.tasksRepository.update).toHaveBeenNthCalledWith(4, 'task-4', {
      recurrenceSeriesId: 'series-1',
      recurrenceIndex: 3,
    });
  });

  it.each([false, true])('conserva requiresFile=%s en todas las ocurrencias', async (requiresFile) => {
    const { service } = buildService();

    await service.createRecurringTaskSeries({ ...baseDto, requiresFile }, 'user-1');

    expect(service.create).toHaveBeenCalledTimes(4);
    for (const [occurrence] of service.create.mock.calls) {
      expect(occurrence.requiresFile).toBe(requiresFile);
    }
  });

  it('rechaza más de 90 ocurrencias sin crear nada', async () => {
    const { service } = buildService();
    const dto = { ...baseDto, frequency: TaskRecurrenceFrequency.DAILY_WEEKDAYS, endDate: '2027-06-01T09:00:00Z' };

    await expect(service.createRecurringTaskSeries(dto, 'user-1')).rejects.toThrow(/máximo permitido/);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('rechaza dueDate anterior o igual a assignedDate', async () => {
    const { service } = buildService();
    const dto = { ...baseDto, dueDate: baseDto.assignedDate };

    await expect(service.createRecurringTaskSeries(dto, 'user-1')).rejects.toThrow(/fecha de entrega/);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('si falla una ocurrencia a mitad, revierte las ya creadas y borra la serie', async () => {
    const { service, createdTasks } = buildService();
    let calls = 0;
    service.create = jest.fn(async (dto: any) => {
      calls++;
      if (calls === 3) throw new Error('fallo simulado en la 3ª ocurrencia');
      const id = `task-${calls}`;
      const task = { id, ...dto };
      createdTasks.push(task);
      return task;
    });

    await expect(service.createRecurringTaskSeries(baseDto, 'user-1')).rejects.toThrow('fallo simulado en la 3ª ocurrencia');

    // Las 2 tareas creadas antes del fallo se revierten vía remove()
    expect(service.remove).toHaveBeenCalledTimes(2);
    expect(service.remove).toHaveBeenCalledWith('task-1', 'user-1');
    expect(service.remove).toHaveBeenCalledWith('task-2', 'user-1');
    expect(service.recurrenceSeriesRepository.delete).toHaveBeenCalledWith('series-1');
    expect(createdTasks).toHaveLength(0);
  });
});
