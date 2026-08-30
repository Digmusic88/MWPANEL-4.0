import { ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { UserRole } from './entities/user.entity';

describe('UsersService', () => {
  const build = () => {
    const userRepo: any = {
      create: jest.fn((value) => ({ ...value })),
      save: jest.fn(async (value) => value),
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    const profileRepo: any = {
      create: jest.fn((value) => ({ ...value })),
      save: jest.fn(async (value) => value),
    };
    return { service: new UsersService(userRepo, profileRepo), userRepo, profileRepo };
  };

  afterEach(() => jest.restoreAllMocks());

  it('crea usuario y perfil mediante el hook seguro de la entidad', async () => {
    const { service, userRepo, profileRepo } = build();
    const dto: any = {
      email: 'new@example.test', password: 'StrongPass!2026',
      firstName: 'New', lastName: 'User', role: UserRole.STUDENT,
    };
    userRepo.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'u1', email: dto.email, profile: { firstName: 'New' } });
    userRepo.save.mockResolvedValue({ id: 'u1', email: dto.email, role: dto.role });

    await expect(service.create(dto)).resolves.toMatchObject({ id: 'u1', email: dto.email });
    expect(userRepo.create).toHaveBeenCalledWith({
      email: dto.email, password: dto.password, role: dto.role,
    });
    expect(profileRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      firstName: 'New', lastName: 'User', user: expect.objectContaining({ id: 'u1' }),
    }));
  });

  it('rechaza emails duplicados con conflicto', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue({ id: 'existing' });
    await expect(service.create({ email: 'used@example.test' } as any))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('pagina y filtra desde una única consulta real', async () => {
    const { service, userRepo } = build();
    const qb: any = {
      leftJoinAndSelect: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(), getCount: jest.fn().mockResolvedValue(12),
      getMany: jest.fn().mockResolvedValue([{ id: 'u1' }]),
    };
    userRepo.createQueryBuilder.mockReturnValue(qb);

    await expect(service.findAll(2, 5, UserRole.TEACHER, 'ana')).resolves.toEqual({
      users: [{ id: 'u1' }], total: 12, page: 2, limit: 5, totalPages: 3,
    });
    expect(qb.skip).toHaveBeenCalledWith(5);
    expect(qb.take).toHaveBeenCalledWith(5);
    expect(qb.andWhere).toHaveBeenCalledWith('user.role = :role', { role: UserRole.TEACHER });
  });

  it('devuelve 404 lógico cuando el usuario no existe', async () => {
    const { service, userRepo } = build();
    userRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('cambia la contraseña administrativa usando newPassword y elimina secretos de la respuesta', async () => {
    const { service, userRepo } = build();
    const user: any = { id: 'u1', email: 'u@example.test', password: 'legacy', temporaryPassword: 'temp' };
    userRepo.findOne.mockResolvedValue(user);
    userRepo.save.mockImplementation(async (value) => value);
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('secure-hash' as never);

    const result: any = await service.update('u1', { newPassword: 'NewPass!2026' });
    expect(user.passwordHash).toBe('secure-hash');
    expect(user.isPasswordTemporary).toBe(false);
    expect(result.password).toBeUndefined();
    expect(result.temporaryPassword).toBeUndefined();
  });

  it('no duplica el hash al cambiar la contraseña de un alumno', async () => {
    const { service, userRepo } = build();
    const user: any = { id: 'u1', profile: null, isPasswordTemporary: true };
    userRepo.findOne
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce(user);
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('one-hash' as never);

    await service.updateStudentProfile('u1', { password: 'StudentPass!2026' });
    expect(user.passwordHash).toBe('one-hash');
    expect(user.password).toBeUndefined();
    expect(userRepo.save).toHaveBeenCalledWith(user);
  });

  it('desactiva usuarios sin borrar sus datos', async () => {
    const { service, userRepo } = build();
    const user: any = { id: 'u1', isActive: true };
    userRepo.findOne.mockResolvedValue(user);
    await service.remove('u1');
    expect(userRepo.save).toHaveBeenCalledWith(expect.objectContaining({ isActive: false }));
  });

  it('elimina la referencia de una foto externa sin tocar archivos ajenos', async () => {
    const { service, userRepo, profileRepo } = build();
    const profile: any = { avatarUrl: 'https://images.example.test/avatar.png' };
    userRepo.findOne.mockResolvedValue({ id: 'u1', profile });

    await expect(service.deleteProfilePhoto('u1')).resolves.toEqual({
      message: 'Foto de perfil eliminada exitosamente',
      avatarUrl: null,
    });
    expect(profile.avatarUrl).toBeNull();
    expect(profileRepo.save).toHaveBeenCalledWith(profile);
  });
});
