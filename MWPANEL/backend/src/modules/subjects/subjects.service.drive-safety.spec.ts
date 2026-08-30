import { NotImplementedException } from '@nestjs/common';
import { SubjectsService } from './subjects.service';

describe('SubjectsService Google Drive safety', () => {
  const subject = { id: 'subject-1', name: 'Lengua' };
  const subjectRepository: any = {
    findOne: jest.fn(),
    remove: jest.fn(),
  };
  const assignmentRepository: any = { count: jest.fn() };
  const service = new SubjectsService(
    subjectRepository,
    assignmentRepository,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    subjectRepository.findOne.mockResolvedValue(subject);
    assignmentRepository.count.mockResolvedValue(0);
  });

  it('no borra la asignatura si se solicita una eliminación remota no soportada', async () => {
    await expect(service.removeSubject('subject-1', true)).rejects.toBeInstanceOf(NotImplementedException);
    expect(subjectRepository.remove).not.toHaveBeenCalled();
  });

  it('no finge que una carpeta remota vacía ha sido inspeccionada', async () => {
    await expect(service.checkSubjectFolderContents('subject-1')).rejects.toBeInstanceOf(NotImplementedException);
  });
});
