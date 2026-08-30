import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TasksService } from './tasks.service';

describe('TasksService.setVisibility', () => {
  function buildService(task: any, teacher: any) {
    const service = Object.create(TasksService.prototype) as TasksService;
    (service as any).findOne = jest.fn().mockResolvedValue(task);
    (service as any).teachersRepository = { findOne: jest.fn().mockResolvedValue(teacher) };
    (service as any).tasksRepository = { update: jest.fn() };
    return service;
  }

  it('rechaza con 400 si la tarea no es Test Yourself', async () => {
    const service = buildService({ id: 't1', teacherId: 'teacher-1', isTestYourself: false }, { id: 'teacher-1' });
    await expect(service.setVisibility('t1', true, 'user-1')).rejects.toThrow(BadRequestException);
  });

  it('lanza 403 si el profesor no es el propietario de la tarea', async () => {
    const service = buildService({ id: 't1', teacherId: 'teacher-OTHER', isTestYourself: true }, { id: 'teacher-1' });
    await expect(service.setVisibility('t1', true, 'user-1')).rejects.toThrow(ForbiddenException);
  });

  it('actualiza visibleToFamilies si la tarea es Test Yourself y el profesor es el propietario', async () => {
    const service = buildService({ id: 't2', teacherId: 'teacher-1', isTestYourself: true }, { id: 'teacher-1' });
    await service.setVisibility('t2', true, 'user-1');
    expect((service as any).tasksRepository.update).toHaveBeenCalledWith('t2', { visibleToFamilies: true });
    expect((service as any).findOne).toHaveBeenCalledTimes(2); // una para leer, otra para devolver el resultado ya actualizado
  });
});
