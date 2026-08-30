import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AttachmentsService } from './attachments.service';

describe('AttachmentsService task folder metadata', () => {
  const createService = (findOne: jest.Mock) => new AttachmentsService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { findOne } as any,
    {} as any,
    {} as any,
  );

  it('usa la tarea, asignatura y curso reales de base de datos', async () => {
    const service = createService(jest.fn().mockResolvedValue({
      id: 'task-1',
      title: 'Fracciones equivalentes',
      academicYear: { name: '2026-2027' },
      subjectAssignment: {
        subject: { name: 'Matemáticas' },
        academicYear: { name: '2025-2026' },
      },
    }));

    await expect((service as any).getTaskInfo('task-1')).resolves.toEqual({
      title: 'Fracciones equivalentes',
      subject: 'Matemáticas',
      academicYear: '2026-2027',
    });
  });

  it('usa el curso de la asignación para tareas legacy sin academicYearId directo', async () => {
    const service = createService(jest.fn().mockResolvedValue({
      id: 'task-legacy',
      title: 'Lectura',
      subjectAssignment: {
        subject: { name: 'Lengua' },
        academicYear: { name: '2025-2026' },
      },
    }));

    await expect((service as any).getTaskInfo('task-legacy')).resolves.toMatchObject({
      academicYear: '2025-2026',
      subject: 'Lengua',
    });
  });

  it('no crea carpetas con datos ficticios si la tarea está incompleta', async () => {
    const service = createService(jest.fn().mockResolvedValue({ id: 'task-1', title: 'Sin relaciones' }));
    await expect((service as any).getTaskInfo('task-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza tareas inexistentes', async () => {
    const service = createService(jest.fn().mockResolvedValue(null));
    await expect((service as any).getTaskInfo('missing')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AttachmentsService task statistics', () => {
  const createService = (attachmentsRepository: any, auditRepository: any) => new AttachmentsService(
    attachmentsRepository,
    {} as any,
    auditRepository,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  it('calcula tamaños y consulta la actividad con el operador IN de TypeORM', async () => {
    const attachmentsRepository = {
      find: jest.fn().mockResolvedValue([
        { id: 'a1', fileSize: '100', mimeType: 'image/png' },
        { id: 'a2', fileSize: '50', mimeType: 'application/pdf' },
      ]),
    };
    const auditRepository = { find: jest.fn().mockResolvedValue([]) };
    const service = createService(attachmentsRepository, auditRepository);
    jest.spyOn(service as any, 'checkViewPermission').mockResolvedValue(undefined);

    await expect(service.getTaskStats('task', 'user')).resolves.toMatchObject({
      totalFiles: 2,
      totalSize: 150,
      filesByType: { image: 1, application: 1 },
    });
    const attachmentIdFilter = auditRepository.find.mock.calls[0][0].where.attachmentId;
    expect(attachmentIdFilter).toMatchObject({ _type: 'in', _value: ['a1', 'a2'] });
  });

  it('no ejecuta una consulta IN vacía cuando la tarea no tiene adjuntos', async () => {
    const attachmentsRepository = { find: jest.fn().mockResolvedValue([]) };
    const auditRepository = { find: jest.fn() };
    const service = createService(attachmentsRepository, auditRepository);
    jest.spyOn(service as any, 'checkViewPermission').mockResolvedValue(undefined);

    await expect(service.getTaskStats('task', 'user')).resolves.toEqual({
      totalFiles: 0,
      totalSize: 0,
      filesByType: {},
      recentActivity: [],
    });
    expect(auditRepository.find).not.toHaveBeenCalled();
  });
});
