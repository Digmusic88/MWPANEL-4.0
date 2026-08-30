import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';

/**
 * Protege el endpoint público de preinscripción SIN SecretariaAuthGuard:
 *  - Exige la cabecera `X-Preinscripcion-Key` == env `PREINSCRIPCION_INTAKE_KEY`.
 *  - Rate-limit sencillo en memoria por IP (ventana deslizante).
 * (El honeypot se comprueba en el handler porque el cuerpo multipart aún no está
 *  parseado en la fase de guard.)
 */
@Injectable()
export class PublicIntakeGuard implements CanActivate {
  private hits = new Map<string, number[]>();
  private readonly windowMs = Number(process.env.PREINSCRIPCION_RATE_WINDOW_MS || 60_000);
  private readonly max = Number(process.env.PREINSCRIPCION_RATE_MAX || 10);

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();

    const expected = process.env.PREINSCRIPCION_INTAKE_KEY || '';
    const provided = req.headers['x-preinscripcion-key'] || '';
    if (!expected) {
      // Config incompleta en el servidor: no permitir intake anónimo por defecto.
      throw new UnauthorizedException('Intake no configurado');
    }
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(String(provided));
    if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
      throw new UnauthorizedException('Clave de preinscripción inválida');
    }

    const ip =
      (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const now = Date.now();
    const arr = (this.hits.get(ip) || []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.max) {
      throw new HttpException('Demasiadas solicitudes, inténtalo más tarde', HttpStatus.TOO_MANY_REQUESTS);
    }
    arr.push(now);
    this.hits.set(ip, arr);

    // Limpieza oportunista para no crecer sin límite
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) {
        if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
      }
    }
    return true;
  }
}
