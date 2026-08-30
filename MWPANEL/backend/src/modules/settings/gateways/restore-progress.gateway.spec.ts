import { RestoreProgressGateway } from './restore-progress.gateway';
import { UserRole } from '../../users/entities/user.entity';

describe('RestoreProgressGateway authentication', () => {
  const jwtService = { verify: jest.fn() };
  const configService = { get: jest.fn().mockReturnValue('test-secret') };
  const usersRepository = { findOne: jest.fn() };

  const createClient = (token: string | undefined = 'valid-token') => ({
    id: 'socket-1',
    handshake: { auth: { token }, headers: {}, query: {} },
    data: {},
    disconnect: jest.fn(),
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(),
  }) as any;

  beforeEach(() => {
    jest.clearAllMocks();
    configService.get.mockReturnValue('test-secret');
  });

  it('acepta únicamente un JWT válido cuyo usuario siga activo y sea administrador', async () => {
    jwtService.verify.mockReturnValue({ sub: 'admin-id', role: UserRole.ADMIN });
    usersRepository.findOne.mockResolvedValue({ id: 'admin-id', role: UserRole.ADMIN, isActive: true });
    const gateway = new RestoreProgressGateway(jwtService as any, configService as any, usersRepository as any);
    const client = createClient();

    await gateway.handleConnection(client);

    expect(jwtService.verify).toHaveBeenCalledWith('valid-token', { secret: 'test-secret' });
    expect(usersRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'admin-id', isActive: true, role: UserRole.ADMIN },
    }));
    expect(client.data).toMatchObject({ userId: 'admin-id', role: UserRole.ADMIN });
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('desconecta tokens inválidos y usuarios no administradores', async () => {
    jwtService.verify.mockReturnValue({ sub: 'teacher-id', role: UserRole.TEACHER });
    usersRepository.findOne.mockResolvedValue(null);
    const gateway = new RestoreProgressGateway(jwtService as any, configService as any, usersRepository as any);
    const client = createClient();

    await gateway.handleConnection(client);

    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('rechaza nombres de sala manipulados aunque el socket esté autenticado', () => {
    const gateway = new RestoreProgressGateway(jwtService as any, configService as any, usersRepository as any);
    const client = createClient();
    client.data.role = UserRole.ADMIN;

    gateway.handleJoinSession({ sessionId: '../restore-secret' }, client);

    expect(client.join).not.toHaveBeenCalled();
    expect(client.emit).toHaveBeenCalledWith('session-error', expect.any(Object));
  });
});
