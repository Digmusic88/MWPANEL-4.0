// backend/src/realtime/realtime.gateway.ts
import {
  WebSocketGateway, WebSocketServer, SubscribeMessage, MessageBody, ConnectedSocket,
  OnGatewayConnection, OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StaffRole } from '../common/staff-role.entity';
import { authenticateSocketToken, SocketUser } from './realtime.auth';
import { PresenceRegistry } from './presence.registry';
import { isValidTopic } from './realtime.topics';

@WebSocketGateway({
  namespace: '/rt',
  path: '/api/secretaria/socket.io',
  cors: {
    origin: process.env.NODE_ENV === 'production'
      ? [/^https:\/\/([a-z0-9-]+\.)*mundoworld\.school$/i]
      : [/^https:\/\/([a-z0-9-]+\.)*mundoworld\.school$/i, /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i],
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private registry = new PresenceRegistry();

  constructor(
    private jwt: JwtService,
    @InjectRepository(StaffRole) private staffRoles: Repository<StaffRole>,
  ) {}

  /**
   * Socket.IO considera la conexión abierta antes de que un `handleConnection`
   * asíncrono haya terminado. Si el cliente envía `subscribe` inmediatamente,
   * el handler puede adelantarse a la consulta de roles. Compartimos la misma
   * promesa de autenticación entre la conexión y todos los eventos para que
   * ninguno se pierda durante esa pequeña ventana.
   */
  private socketUser(client: Socket): Promise<SocketUser> {
    if (client.data.user) return Promise.resolve(client.data.user as SocketUser);
    if (!client.data.authentication) {
      const token = client.handshake.auth?.token as string | undefined;
      client.data.authentication = authenticateSocketToken(token, this.jwt, this.staffRoles)
        .then((user) => {
          client.data.user = user;
          return user;
        });
    }
    return client.data.authentication as Promise<SocketUser>;
  }

  private isOnlyTeacher(user: SocketUser): boolean {
    return user.secretariaRoles.includes('secretaria_teacher')
      && !user.secretariaRoles.some((role) => ['secretaria_admin', 'secretaria_staff', 'direccion'].includes(role));
  }

  private canAccessTopic(user: SocketUser, topic: string): boolean {
    if (!this.isOnlyTeacher(user)) return true;
    return ['groups', 'schedule_slots', 'attendance', 'tareas', 'level_tests', 'examenes', 'eventos', 'meetings', 'notebook'].includes(topic);
  }

  private canAccessRoom(user: SocketUser, roomKey: string): boolean {
    if (roomKey === 'global') return true;
    if (!/^(family|student):[0-9a-f-]{36}$/i.test(roomKey)) return false;
    return !this.isOnlyTeacher(user);
  }

  async handleConnection(client: Socket) {
    try {
      await this.socketUser(client);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const affected = this.registry.leave(client.id);
    for (const roomKey of affected) {
      this.server.to(roomKey).emit('presence', { roomKey, present: this.registry.list(roomKey) });
    }
  }

  @SubscribeMessage('subscribe')
  async onSubscribe(@ConnectedSocket() client: Socket, @MessageBody() body: { topics: string[] }) {
    if (!Array.isArray(body?.topics)) return;
    let user: SocketUser;
    try { user = await this.socketUser(client); } catch { return; }
    for (const t of body.topics.slice(0, 32)) {
      if (isValidTopic(t) && this.canAccessTopic(user, t)) client.join(`topic:${t}`);
    }
  }

  @SubscribeMessage('unsubscribe')
  onUnsubscribe(@ConnectedSocket() client: Socket, @MessageBody() body: { topics: string[] }) {
    for (const t of body?.topics ?? []) client.leave(`topic:${t}`);
  }

  @SubscribeMessage('presence:join')
  async onPresenceJoin(@ConnectedSocket() client: Socket, @MessageBody() body: { roomKey: string }) {
    if (!body?.roomKey) return;
    let user: SocketUser;
    try { user = await this.socketUser(client); } catch { return; }
    if (!this.canAccessRoom(user, body.roomKey)) return;
    client.join(body.roomKey);
    this.registry.join(body.roomKey, client.id, user.userId, user.displayName);
    this.server.to(body.roomKey).emit('presence', { roomKey: body.roomKey, present: this.registry.list(body.roomKey) });
  }

  @SubscribeMessage('presence:leave')
  async onPresenceLeave(@ConnectedSocket() client: Socket, @MessageBody() body: { roomKey: string }) {
    if (!body?.roomKey) return;
    try { await this.socketUser(client); } catch { return; }
    client.leave(body.roomKey);
    this.registry.leaveRoom(client.id, body.roomKey);
    this.server.to(body.roomKey).emit('presence', { roomKey: body.roomKey, present: this.registry.list(body.roomKey) });
  }

  @SubscribeMessage('edit:start')
  async onEditStart(@ConnectedSocket() client: Socket, @MessageBody() body: { roomKey: string; targetKey: string }) {
    if (!body?.roomKey) return;
    let user: SocketUser;
    try { user = await this.socketUser(client); } catch { return; }
    if (!this.canAccessRoom(user, body.roomKey)) return;
    if (typeof body.targetKey !== 'string' || body.targetKey.length > 128) return;
    this.registry.setEditing(client.id, body.roomKey, body.targetKey ?? null);
    this.server.to(body.roomKey).emit('presence', { roomKey: body.roomKey, present: this.registry.list(body.roomKey) });
  }

  @SubscribeMessage('edit:stop')
  async onEditStop(@ConnectedSocket() client: Socket, @MessageBody() body: { roomKey: string }) {
    if (!body?.roomKey) return;
    try { await this.socketUser(client); } catch { return; }
    this.registry.setEditing(client.id, body.roomKey, null);
    this.server.to(body.roomKey).emit('presence', { roomKey: body.roomKey, present: this.registry.list(body.roomKey) });
  }

  // Llamado por ChangeFeedService al recibir un NOTIFY.
  broadcastChange(topic: string, action: string) {
    this.server.to(`topic:${topic}`).emit('change', { topic, action });
  }
}
