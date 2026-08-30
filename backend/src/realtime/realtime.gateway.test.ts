import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { Socket } from 'socket.io';
import { StaffRole } from '../common/staff-role.entity';
import { RealtimeGateway } from './realtime.gateway';

function controlledRoles() {
  let release!: (roles: Array<{ role: string }>) => void;
  const promise = new Promise<Array<{ role: string }>>((resolve) => { release = resolve; });
  return { promise, release };
}

function fakeSocket(joined: string[]): Socket {
  return {
    id: 'socket-test',
    data: {},
    handshake: { auth: { token: 'valid-token' } },
    join: (room: string) => { joined.push(room); },
    disconnect: () => undefined,
  } as unknown as Socket;
}

test('subscribe espera la autenticación asíncrona y no pierde el primer topic', async () => {
  const roles = controlledRoles();
  const jwt = { verify: () => ({ sub: 'user-1', email: 'staff@example.test' }) } as unknown as JwtService;
  const repository = { find: () => roles.promise } as unknown as Repository<StaffRole>;
  const gateway = new RealtimeGateway(jwt, repository);
  const joined: string[] = [];
  const socket = fakeSocket(joined);

  const subscribing = gateway.onSubscribe(socket, { topics: ['intake_notifications'] });
  assert.deepEqual(joined, []);
  roles.release([{ role: 'secretaria_staff' }]);
  await subscribing;

  assert.deepEqual(joined, ['topic:intake_notifications']);
  assert.equal((socket.data.user as any).userId, 'user-1');
});

test('subscribe mantiene intake_notifications fuera del alcance de un profesor', async () => {
  const jwt = { verify: () => ({ sub: 'teacher-1', email: 'teacher@example.test' }) } as unknown as JwtService;
  const repository = {
    find: async () => [{ role: 'secretaria_teacher' }],
  } as unknown as Repository<StaffRole>;
  const gateway = new RealtimeGateway(jwt, repository);
  const joined: string[] = [];

  await gateway.onSubscribe(fakeSocket(joined), { topics: ['intake_notifications', 'meetings'] });

  assert.deepEqual(joined, ['topic:meetings']);
});
