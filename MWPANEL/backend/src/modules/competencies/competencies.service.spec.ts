import { NotFoundException } from '@nestjs/common';
import { CompetenciesService } from './competencies.service';
import { ExitProfileType } from './entities/exit-profile.entity';

describe('CompetenciesService', () => {
  const build = () => {
    const competencyRepo: any = { find: jest.fn(), findOne: jest.fn() };
    const exitProfileRepo: any = { find: jest.fn(), findOne: jest.fn() };
    const emptyRepo: any = {};
    const service = new CompetenciesService(
      competencyRepo,
      exitProfileRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
      emptyRepo,
    );
    return { service, competencyRepo, exitProfileRepo };
  };

  it('devuelve las competencias persistidas sin inventar relaciones', async () => {
    const { service, competencyRepo } = build();
    const rows = [{ id: 'c1', code: 'CCL' }];
    competencyRepo.find.mockResolvedValue(rows);

    await expect(service.findAll()).resolves.toBe(rows);
    expect(competencyRepo.find).toHaveBeenCalledWith();
  });

  it('devuelve una competencia real por id', async () => {
    const { service, competencyRepo } = build();
    const row = { id: 'c1', code: 'CCL' };
    competencyRepo.findOne.mockResolvedValue(row);

    await expect(service.findOne('c1')).resolves.toBe(row);
    expect(competencyRepo.findOne).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('responde 404 lógico cuando la competencia no existe', async () => {
    const { service, competencyRepo } = build();
    competencyRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('mapea PRIMARIA al perfil de salida oficial y evita inventarlo para INFANTIL', async () => {
    const { service, exitProfileRepo } = build();
    exitProfileRepo.find.mockResolvedValue([{ id: 'p1' }]);

    await expect(service.findAllExitProfiles('PRIMARIA')).resolves.toEqual([{ id: 'p1' }]);
    expect(exitProfileRepo.find).toHaveBeenCalledWith({
      order: { type: 'ASC' },
      where: { type: ExitProfileType.PRIMARY },
    });
    await expect(service.findAllExitProfiles('INFANTIL')).resolves.toEqual([]);
  });

  it('falla con claridad si no existe el perfil solicitado', async () => {
    const { service, exitProfileRepo } = build();
    exitProfileRepo.findOne.mockResolvedValue(null);
    await expect(service.findExitProfileByType(ExitProfileType.BASIC_EDUCATION))
      .rejects.toBeInstanceOf(NotFoundException);
  });
});
