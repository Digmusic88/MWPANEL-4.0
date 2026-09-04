import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { TasksService } from './tasks.service';

describe('TasksService — edición/borrado en bloque de series recurrentes', () => {
  const buildService = () => {
    const service = Object.create(TasksService.prototype) as any;
    const tasks = [
      { id: 't1', recurrenceSeriesId: 'series-1', recurrenceIndex: 0, title: 'Semana 1' },
      { id: 't2', recurrenceSeriesId: 'series-1', recurrenceIndex: 1, title: 'Semana 2' },
      { id: 't3', recurrenceSeriesId: 'series-1', recurrenceIndex: 2, title: 'Semana 3' },
    ];
    service.teachersRepository = { findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }) };
    service.recurrenceSeriesRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'series-1', teacherId: 'teacher-1' }),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service.tasksRepository = {
      findOne: jest.fn(async ({ where }: any) => tasks.find((t) => t.id === where.id) || null),
      find: jest.fn(async () => [...tasks]),
    };
    service.update = jest.fn(async (id: string, dto: any) => ({ ...tasks.find((t) => t.id === id), ...dto }));
    service.remove = jest.fn(async (id: string) => {
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx >= 0) tasks.splice(idx, 1);
    });
    return { service, tasks };
  };

  describe('updateRecurrenceSeries', () => {
    it('scope=all aplica el cambio a las 3 tareas de la serie', async () => {
      const { service } = buildService();
      const result = await service.updateRecurrenceSeries('series-1', { title: 'Nuevo título' }, 'user-1', 'all');
      expect(result).toHaveLength(3);
      expect(service.update).toHaveBeenCalledTimes(3);
      expect(service.update).toHaveBeenCalledWith('t1', { title: 'Nuevo título' }, 'user-1');
    });

    it('scope=future con fromTaskId=t2 solo afecta a t2 y t3 (no a t1)', async () => {
      const { service } = buildService();
      const result = await service.updateRecurrenceSeries('series-1', { title: 'X' }, 'user-1', 'future', 't2');
      expect(result).toHaveLength(2);
      expect(service.update).toHaveBeenCalledWith('t2', { title: 'X' }, 'user-1');
      expect(service.update).toHaveBeenCalledWith('t3', { title: 'X' }, 'user-1');
      expect(service.update).not.toHaveBeenCalledWith('t1', expect.anything(), expect.anything());
    });

    it('scope=future sin fromTaskId lanza BadRequestException', async () => {
      const { service } = buildService();
      await expect(service.updateRecurrenceSeries('series-1', {}, 'user-1', 'future')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza si el profesor no es dueño de la serie', async () => {
      const { service } = buildService();
      service.recurrenceSeriesRepository.findOne.mockResolvedValue({ id: 'series-1', teacherId: 'otro-teacher' });
      await expect(service.updateRecurrenceSeries('series-1', {}, 'user-1', 'all')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('serie inexistente lanza NotFoundException', async () => {
      const { service } = buildService();
      service.recurrenceSeriesRepository.findOne.mockResolvedValue(null);
      await expect(service.updateRecurrenceSeries('series-x', {}, 'user-1', 'all')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('deleteRecurrenceSeries', () => {
    it('scope=this borra solo la tarea indicada (delega en remove() existente)', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'this', 't2');
      expect(result).toEqual({ deletedCount: 1 });
      expect(service.remove).toHaveBeenCalledWith('t2', 'user-1');
      expect(service.remove).toHaveBeenCalledTimes(1);
      expect(tasks.map((t) => t.id)).toEqual(['t1', 't3']);
    });

    it('scope=future con fromTaskId=t2 borra t2 y t3, no t1', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'future', 't2');
      expect(result).toEqual({ deletedCount: 2 });
      expect(tasks.map((t) => t.id)).toEqual(['t1']);
    });

    it('scope=all borra las 3 tareas y la fila de la serie', async () => {
      const { service, tasks } = buildService();
      const result = await service.deleteRecurrenceSeries('series-1', 'user-1', 'all');
      expect(result).toEqual({ deletedCount: 3 });
      expect(tasks).toHaveLength(0);
      expect(service.recurrenceSeriesRepository.delete).toHaveBeenCalledWith('series-1');
    });
  });

  describe('getRecurrenceSeriesTasks', () => {
    it('devuelve las tareas de la serie ordenadas por recurrenceIndex', async () => {
      const { service } = buildService();
      const result = await service.getRecurrenceSeriesTasks('series-1', 'user-1');
      expect(result.map((t: any) => t.id)).toEqual(['t1', 't2', 't3']);
    });
  });
});
