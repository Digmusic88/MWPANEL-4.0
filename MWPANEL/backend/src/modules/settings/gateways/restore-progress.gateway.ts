import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PUBLIC_PLATFORM_URL } from '../../../common/utils/platform-url';
import { User, UserRole } from '../../users/entities/user.entity';

const restoreAllowedOrigins = process.env.NODE_ENV === 'production'
  ? [PUBLIC_PLATFORM_URL]
  : [PUBLIC_PLATFORM_URL, 'http://localhost:5173', 'https://localhost:5173'];

export interface RestoreProgressEvent {
  sessionId: string;
  progress: number;
  message: string;
  step: string;
  totalSteps: number;
  currentStep: number;
  estimatedTimeRemaining?: number;
  error?: string;
  completed?: boolean;
  cancelled?: boolean;
}

export interface RestoreStatusEvent {
  sessionId: string;
  status: 'starting' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  data?: any;
  error?: string;
}

@WebSocketGateway({
  cors: {
    origin: restoreAllowedOrigins,
    credentials: true,
  },
  namespace: '/restore-progress',
})
export class RestoreProgressGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RestoreProgressGateway.name);
  private activeRestoreSessions = new Map<string, string>(); // sessionId -> socketId
  private userSockets = new Map<string, string>(); // userId -> socketId

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const rawToken = client.handshake.auth?.token
        || client.handshake.headers?.authorization
        || client.handshake.query?.token;
      const token = typeof rawToken === 'string' ? rawToken.replace(/^Bearer\s+/i, '') : '';
      if (!token) {
        this.logger.warn('WebSocket connection attempted without token');
        client.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('app.jwt.secret'),
      });
      const userId = payload?.sub;
      if (!userId) throw new Error('Token sin identidad');

      const user = await this.usersRepository.findOne({
        where: { id: userId, isActive: true, role: UserRole.ADMIN },
        select: ['id', 'role', 'isActive'],
      });
      if (!user) {
        this.logger.warn('Restore WebSocket rejected for inactive or non-admin user');
        client.disconnect(true);
        return;
      }

      client.data.userId = user.id;
      client.data.role = user.role;
      this.userSockets.set(user.id, client.id);
      this.logger.log(`Admin ${user.id} connected for restore progress tracking`);
    } catch (error) {
      this.logger.warn(`Restore WebSocket authentication failed: ${error instanceof Error ? error.message : String(error)}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    try {
      // Remove user socket mapping
      for (const [userId, socketId] of this.userSockets.entries()) {
        if (socketId === client.id) {
          this.userSockets.delete(userId);
          this.logger.log(`User ${userId} disconnected from restore progress tracking`);
          break;
        }
      }

      // Remove active session mapping
      for (const [sessionId, socketId] of this.activeRestoreSessions.entries()) {
        if (socketId === client.id) {
          this.activeRestoreSessions.delete(sessionId);
          this.logger.log(`Restore session ${sessionId} disconnected`);
          break;
        }
      }
    } catch (error) {
      this.logger.error('Error handling disconnect:', error);
    }
  }

  @SubscribeMessage('join-restore-session')
  handleJoinSession(
    @MessageBody() data: { sessionId: string },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      const { sessionId } = data;
      if (client.data.role !== UserRole.ADMIN || !this.isValidSessionId(sessionId)) {
        client.emit('session-error', { error: 'Sesión no válida o no autorizada' });
        return;
      }
      client.join(sessionId);
      this.activeRestoreSessions.set(sessionId, client.id);
      this.logger.log(`Client joined restore session: ${sessionId}`);
      
      client.emit('session-joined', { sessionId, status: 'connected' });
    } catch (error) {
      this.logger.error('Error joining restore session:', error);
      client.emit('session-error', { error: 'Failed to join session' });
    }
  }

  @SubscribeMessage('leave-restore-session')
  handleLeaveSession(
    @MessageBody() data: { sessionId: string },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      const { sessionId } = data;
      if (client.data.role !== UserRole.ADMIN || !this.isValidSessionId(sessionId)) return;
      client.leave(sessionId);
      this.activeRestoreSessions.delete(sessionId);
      this.logger.log(`Client left restore session: ${sessionId}`);
    } catch (error) {
      this.logger.error('Error leaving restore session:', error);
    }
  }

  // Public methods for emitting progress events

  emitProgress(sessionId: string, progressData: RestoreProgressEvent) {
    try {
      this.server.to(sessionId).emit('restore-progress', progressData);
      this.logger.debug(`Progress emitted for session ${sessionId}: ${progressData.progress}%`);
    } catch (error) {
      this.logger.error('Error emitting progress:', error);
    }
  }

  emitStatus(sessionId: string, statusData: RestoreStatusEvent) {
    try {
      this.server.to(sessionId).emit('restore-status', statusData);
      this.logger.log(`Status emitted for session ${sessionId}: ${statusData.status}`);
    } catch (error) {
      this.logger.error('Error emitting status:', error);
    }
  }

  emitError(sessionId: string, error: string, details?: any) {
    try {
      const errorData = {
        sessionId,
        error,
        details,
        timestamp: new Date().toISOString(),
      };
      this.server.to(sessionId).emit('restore-error', errorData);
      this.logger.error(`Error emitted for session ${sessionId}: ${error}`);
    } catch (err) {
      this.logger.error('Error emitting error:', err);
    }
  }

  emitCompletion(sessionId: string, result: any) {
    try {
      const completionData = {
        sessionId,
        result,
        completed: true,
        timestamp: new Date().toISOString(),
      };
      this.server.to(sessionId).emit('restore-completed', completionData);
      this.logger.log(`Completion emitted for session ${sessionId}`);
      
      // Clean up session
      this.activeRestoreSessions.delete(sessionId);
    } catch (error) {
      this.logger.error('Error emitting completion:', error);
    }
  }

  // Utility methods

  isSessionActive(sessionId: string): boolean {
    return this.activeRestoreSessions.has(sessionId);
  }

  getActiveSessionsCount(): number {
    return this.activeRestoreSessions.size;
  }

  getActiveSessions(): string[] {
    return Array.from(this.activeRestoreSessions.keys());
  }

  // Broadcast to all connected admin users
  broadcastToAdmins(event: string, data: any) {
    try {
      this.server.emit(event, data);
      this.logger.debug(`Broadcast to admins: ${event}`);
    } catch (error) {
      this.logger.error('Error broadcasting to admins:', error);
    }
  }

  // Send notification to specific user
  notifyUser(userId: string, event: string, data: any) {
    try {
      const socketId = this.userSockets.get(userId);
      if (socketId) {
        this.server.to(socketId).emit(event, data);
        this.logger.debug(`Notification sent to user ${userId}: ${event}`);
      }
    } catch (error) {
      this.logger.error('Error notifying user:', error);
    }
  }

  private isValidSessionId(sessionId: unknown): sessionId is string {
    return typeof sessionId === 'string'
      && sessionId.length >= 8
      && sessionId.length <= 100
      && /^[a-zA-Z0-9_-]+$/.test(sessionId);
  }
}
