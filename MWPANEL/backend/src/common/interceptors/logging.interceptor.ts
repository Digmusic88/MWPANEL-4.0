import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { LoggerService } from '../services/logger.service';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(private logger: LoggerService) {
    this.logger.setContext('HTTP');
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const method = request.method;
    // Use the route template rather than the raw URL. The raw URL may contain
    // student IDs, search terms or other personal data in path/query values.
    const routePath = request.route?.path;
    const url = routePath ? `${request.baseUrl || ''}${routePath}` : request.path;
    const authenticated = Boolean(request.user);
    const actorRole = request.user?.role || 'anonymous';

    const now = Date.now();

    // Log de entrada de la petición
    this.logger.http(`Incoming ${method} ${url}`, {
      method,
      url,
      authenticated,
      actorRole,
    });

    return next.handle().pipe(
      tap({
        next: (data) => {
          const duration = Date.now() - now;
          const statusCode = response.statusCode;

          // Skip logging for streaming responses (proxy endpoints, file downloads, etc.)
          const isStreamingResponse = url.includes('/proxy/') || 
                                      response.get('content-disposition') || 
                                      data instanceof Buffer ||
                                      (typeof data === 'object' && data && data.constructor.name === 'StreamableFile');

          if (isStreamingResponse) {
            this.logger.http(`Streaming ${method} ${url} ${statusCode} - ${duration}ms`, {
              method,
              url,
              statusCode,
              duration,
              authenticated,
              actorRole,
              responseType: 'stream',
            });
          } else {
            // Log de respuesta exitosa para respuestas regulares
            let responseSize = 0;
            try {
              responseSize = data ? JSON.stringify(data).length : 0;
            } catch (err) {
              responseSize = -1; // Indica que no se pudo serializar
            }
            
            this.logger.http(`Outgoing ${method} ${url} ${statusCode} - ${duration}ms`, {
              method,
              url,
              statusCode,
              duration,
              authenticated,
              actorRole,
              responseSize,
            });
          }

          // Log de rendimiento para peticiones lentas
          if (duration > 1000) {
            this.logger.performance(`Slow request: ${method} ${url}`, duration, {
              method,
              url,
              authenticated,
              actorRole,
            });
          }
        },
        error: (error) => {
          const duration = Date.now() - now;
          const statusCode = error.status || 500;

          // Log de error
          this.logger.error(
            `Error ${method} ${url} ${statusCode} - ${duration}ms (${error?.constructor?.name || 'Error'})`,
            undefined,
            'HTTP',
          );

          // Authentication/authorization failures are logged without raw IP,
          // user IDs, request bodies, query values or entity identifiers.
          if (statusCode === 401 || statusCode === 403) {
            this.logger.security('Access denied', {
              method,
              url,
              authenticated,
              actorRole,
              statusCode,
            });
          }
        },
      }),
    );
  }

}
