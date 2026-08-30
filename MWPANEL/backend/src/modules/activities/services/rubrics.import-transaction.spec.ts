import { RubricsService } from './rubrics.service';

describe('RubricsService competency import transaction', () => {
  it('uses one manager for every write and rolls back on a mapping failure', async () => {
    const manager = { marker: 'transaction-manager' };
    const queryRunner = {
      manager,
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
    };
    const service = Object.create(RubricsService.prototype) as any;
    service.dataSource = { createQueryRunner: jest.fn(() => queryRunner) };
    service.rubricUtilsService = {
      parseMarkdownTableWithCompetencies: jest.fn().mockReturnValue({
        criteria: [{ name: 'Criterio', order: 0, weight: 1 }],
        levels: [{ name: 'Nivel', order: 0, scoreValue: 1, color: '#000000' }],
        cells: [{ content: 'Descriptor' }],
      }),
    };
    service.create = jest.fn().mockResolvedValue({ id: 'rubric-id' });
    service.updateCellsContent = jest.fn().mockResolvedValue({ id: 'rubric-id' });
    service.convertCompetencyMappingsToUUIDs = jest.fn().mockResolvedValue([
      { criterionIndex: 0, competencyId: 'competency-id' },
    ]);
    service.assignCompetenciesToCriteria = jest.fn().mockRejectedValue(
      new Error('mapping failed'),
    );

    await expect(service.importWithCompetencies({
      includeCompetencies: true,
      format: 'markdown',
      name: 'Rúbrica',
      data: '| tabla |',
      competencyMappings: [{ criterionIndex: 0, competencyId: 'CCL' }],
    }, 'user-id')).rejects.toThrow('mapping failed');

    expect(service.create).toHaveBeenCalledWith(
      expect.any(Object),
      'user-id',
      manager,
    );
    expect(service.updateCellsContent).toHaveBeenCalledWith(
      'rubric-id',
      expect.any(Array),
      manager,
    );
    expect(service.convertCompetencyMappingsToUUIDs).toHaveBeenCalledWith(
      expect.any(Array),
      manager,
    );
    expect(service.assignCompetenciesToCriteria).toHaveBeenCalledWith(
      'rubric-id',
      expect.any(Array),
      manager,
    );
    expect(queryRunner.commitTransaction).not.toHaveBeenCalled();
    expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(queryRunner.release).toHaveBeenCalledTimes(1);
  });
});
