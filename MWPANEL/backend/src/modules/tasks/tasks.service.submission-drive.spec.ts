import { TasksService } from './tasks.service';
import { TaskStatus } from './entities';

describe('TasksService.uploadSubmissionAttachments — integración con Google Drive', () => {
  const buildService = (driveConfigured: boolean) => {
    const service = Object.create(TasksService.prototype) as any;
    const savedAttachments: any[] = [];

    service.submissionsRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sub-1',
        studentId: 'student-1',
        task: {
          id: 'task-1',
          title: 'Redacción',
          status: TaskStatus.PUBLISHED,
          academicYear: { name: '2025-2026' },
          subjectAssignment: {
            subject: { name: 'Lengua' },
            classGroup: { courses: [{ name: '3º Primaria' }] },
            academicYear: null,
          },
        },
      }),
    };
    service.studentsRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'student-1',
        user: { profile: { firstName: 'Ana', lastName: 'García' } },
      }),
    };
    service.submissionAttachmentsRepository = {
      maximum: jest.fn().mockResolvedValue(0),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (attachments: any[]) => {
        savedAttachments.push(...attachments);
        return attachments;
      }),
    };
    service.googleDriveService = {
      isConfigured: jest.fn().mockReturnValue(driveConfigured),
      uploadTaskAttachment: jest.fn().mockResolvedValue({
        fileId: 'drive-file-1',
        folderId: 'drive-folder-1',
        webViewLink: 'https://drive.google.com/view/drive-file-1',
        downloadLink: 'https://drive.google.com/uc?id=drive-file-1',
      }),
    };
    service.logger = { warn: jest.fn() };
    service.currentAcademicYearService = { getCurrentName: jest.fn().mockResolvedValue('2025-2026') };

    return { service, savedAttachments };
  };

  const file = {
    filename: 'tmp-abc123',
    originalname: 'redaccion.pdf',
    mimetype: 'application/pdf',
    size: 1024,
    path: '/tmp/uploads/tmp-abc123',
  } as any;

  it('con Google Drive configurado, sube el archivo a Drive y guarda los 4 campos', async () => {
    const { service, savedAttachments } = buildService(true);
    jest.spyOn(require('fs'), 'readFileSync').mockReturnValue(Buffer.from('contenido'));
    jest.spyOn(require('fs'), 'unlinkSync').mockImplementation(() => undefined);

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(service.googleDriveService.uploadTaskAttachment).toHaveBeenCalledWith(
      Buffer.from('contenido'),
      'redaccion.pdf',
      'application/pdf',
      'submission',
      expect.objectContaining({
        academicYear: '2025-2026',
        subject: 'Lengua',
        taskTitle: 'Redacción',
        studentName: 'Ana García',
      }),
    );
    expect(savedAttachments[0].driveFileId).toBe('drive-file-1');
    expect(savedAttachments[0].driveFolderId).toBe('drive-folder-1');
    expect(savedAttachments[0].driveWebViewLink).toBe('https://drive.google.com/view/drive-file-1');
    expect(savedAttachments[0].driveDownloadLink).toBe('https://drive.google.com/uc?id=drive-file-1');
    expect(savedAttachments[0].path).toBeNull();
  });

  it('sin Google Drive configurado, mantiene el guardado local (fallback, sin romper nada)', async () => {
    const { service, savedAttachments } = buildService(false);

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(service.googleDriveService.uploadTaskAttachment).not.toHaveBeenCalled();
    expect(savedAttachments[0].path).toBe('/tmp/uploads/tmp-abc123');
    expect(savedAttachments[0].driveFileId).toBeUndefined();
  });

  it('si Google Drive falla durante la subida, conserva la entrega local', async () => {
    const { service, savedAttachments } = buildService(true);
    jest.spyOn(require('fs'), 'readFileSync').mockReturnValue(Buffer.from('contenido'));
    service.googleDriveService.uploadTaskAttachment.mockRejectedValue(
      new Error('invalid_grant')
    );

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(savedAttachments[0].path).toBe('/tmp/uploads/tmp-abc123');
    expect(savedAttachments[0].driveFileId).toBeUndefined();
    expect(service.logger.warn).toHaveBeenCalled();
  });

  it('cuando classGroup.courses está vacío/ausente, usa el nombre del classGroup como courseName (no undefined)', async () => {
    const { service } = buildService(true);
    jest.spyOn(require('fs'), 'readFileSync').mockReturnValue(Buffer.from('contenido'));
    jest.spyOn(require('fs'), 'unlinkSync').mockImplementation(() => undefined);

    // Reemplaza el submission del mock por defecto con un classGroup sin cursos asociados
    service.submissionsRepository.findOne = jest.fn().mockResolvedValue({
      id: 'sub-1',
      studentId: 'student-1',
      task: {
        id: 'task-1',
        title: 'Redacción',
        status: TaskStatus.PUBLISHED,
        academicYear: { name: '2025-2026' },
        subjectAssignment: {
          subject: { name: 'Lengua' },
          classGroup: { name: '3º Primaria A', courses: [] },
          academicYear: null,
        },
      },
    });

    await service.uploadSubmissionAttachments('sub-1', [file], 'user-1');

    expect(service.googleDriveService.uploadTaskAttachment).toHaveBeenCalledWith(
      Buffer.from('contenido'),
      'redaccion.pdf',
      'application/pdf',
      'submission',
      expect.objectContaining({
        courseName: '3º Primaria A',
      }),
    );
  });
});

describe('TasksService.uploadTaskAttachments — almacenamiento resiliente', () => {
  const file = {
    filename: 'task-local-1.pdf',
    originalname: 'instrucciones.pdf',
    mimetype: 'application/pdf',
    size: 2048,
    path: '/app/uploads/tasks/task-local-1.pdf',
  } as any;

  const buildService = (driveConfigured: boolean) => {
    const service = Object.create(TasksService.prototype) as any;
    const savedAttachments: any[] = [];
    service.tasksRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 'task-1',
        title: 'Investigación',
        teacherId: 'teacher-1',
        academicYear: { name: '2026-2027' },
        subjectAssignment: {
          subject: { name: 'Ciencias' },
          classGroup: { courses: [{ name: '6º Primaria' }] },
        },
      }),
    };
    service.teachersRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'teacher-1' }),
    };
    service.attachmentsRepository = {
      create: jest.fn((data: any) => data),
      save: jest.fn(async (attachments: any[]) => {
        savedAttachments.push(...attachments);
        return attachments;
      }),
    };
    service.googleDriveService = {
      isConfigured: jest.fn().mockReturnValue(driveConfigured),
      uploadFile: jest.fn().mockResolvedValue({
        fileId: 'drive-task-1',
        folderId: 'drive-folder-1',
        webViewLink: 'https://drive.google.com/view/drive-task-1',
        downloadLink: 'https://drive.google.com/uc?id=drive-task-1',
      }),
    };
    service.currentAcademicYearService = {
      getCurrentName: jest.fn().mockResolvedValue('2026-2027'),
    };
    service.logger = { warn: jest.fn() };
    return { service, savedAttachments };
  };

  it('sin Drive guarda el material del profesor en el volumen local', async () => {
    const { service, savedAttachments } = buildService(false);

    await service.uploadTaskAttachments('task-1', [file], 'user-1');

    expect(service.googleDriveService.uploadFile).not.toHaveBeenCalled();
    expect(savedAttachments[0].path).toBe(file.path);
    expect(savedAttachments[0].driveFileId).toBeUndefined();
  });

  it('si Drive falla conserva el material local en vez de rechazar la subida', async () => {
    const { service, savedAttachments } = buildService(true);
    jest.spyOn(require('fs'), 'readFileSync').mockReturnValue(Buffer.from('contenido'));
    service.googleDriveService.uploadFile.mockRejectedValue(new Error('invalid_grant'));

    await service.uploadTaskAttachments('task-1', [file], 'user-1');

    expect(savedAttachments[0].path).toBe(file.path);
    expect(savedAttachments[0].driveFileId).toBeUndefined();
    expect(service.logger.warn).toHaveBeenCalled();
  });
});
