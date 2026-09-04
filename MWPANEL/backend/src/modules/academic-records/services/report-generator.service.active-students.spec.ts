import { ReportGeneratorService } from './report-generator.service';

describe('ReportGeneratorService — alumnos inactivos', () => {
  it('generateClassReport pide solo alumnos activos al repositorio', async () => {
    const service = Object.create(ReportGeneratorService.prototype) as any;
    service.settingsService = { isModuleEnabled: jest.fn().mockResolvedValue(true) };
    service.studentsRepository = { find: jest.fn().mockResolvedValue([]) };

    await expect(
      service.generateClassReport('cg-1', '2025-2026'),
    ).rejects.toThrow('No se encontraron estudiantes para esta clase');

    expect(service.studentsRepository.find).toHaveBeenCalledWith({
      where: { classGroups: { id: 'cg-1' }, user: { isActive: true } },
      relations: ['user', 'user.profile', 'classGroup'],
    });
  });
});
