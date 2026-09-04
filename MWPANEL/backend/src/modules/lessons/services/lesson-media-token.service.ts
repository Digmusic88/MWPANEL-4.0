import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

interface LessonMediaTokenPayload {
  resourceId: string;
  userId: string;
  expiresAt: number;
}

@Injectable()
export class LessonMediaTokenService {
  private readonly secret: string;

  constructor(configService: ConfigService) {
    const configuredSecret = configService.get<string>('JWT_SECRET');
    if (!configuredSecret || configuredSecret.length < 32) {
      throw new Error('JWT_SECRET is required to sign lesson media URLs');
    }
    this.secret = configuredSecret;
  }

  issue(resourceId: string, userId: string, ttlMs = 10 * 60 * 1000) {
    const payload: LessonMediaTokenPayload = {
      resourceId,
      userId,
      expiresAt: Date.now() + ttlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = this.sign(encoded);
    return {
      token: `${encoded}.${signature}`,
      expiresAt: new Date(payload.expiresAt).toISOString(),
    };
  }

  verify(token: string, expectedResourceId: string): LessonMediaTokenPayload {
    const [encoded, suppliedSignature, extra] = String(token || '').split('.');
    if (!encoded || !suppliedSignature || extra) throw new UnauthorizedException('Enlace de reproducción no válido');

    const expectedSignature = this.sign(encoded);
    const suppliedBuffer = Buffer.from(suppliedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) {
      throw new UnauthorizedException('Enlace de reproducción no válido');
    }

    let payload: LessonMediaTokenPayload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Enlace de reproducción no válido');
    }

    if (payload.resourceId !== expectedResourceId || !payload.userId || payload.expiresAt <= Date.now()) {
      throw new UnauthorizedException('El enlace de reproducción ha caducado');
    }
    return payload;
  }

  private sign(value: string) {
    return createHmac('sha256', this.secret).update(value).digest('base64url');
  }
}
