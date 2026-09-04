import {
  ForbiddenException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

const DEFAULT_MW_PANEL_API = 'http://mw-panel-backend-prod:3000/api';

@Injectable()
export class TeacherReplicationProxyService {
  private readonly baseUrl = (
    process.env.MWPANEL_API_URL || DEFAULT_MW_PANEL_API
  ).replace(/\/$/, '');

  getStatus(authorization: string, includeInactive = false) {
    return this.request(
      `/admin/secretaria-teacher-replication/status?includeInactive=${includeInactive}`,
      authorization,
    );
  }

  preview(authorization: string, body: unknown) {
    return this.request(
      '/admin/secretaria-teacher-replication/preview',
      authorization,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  reconcile(authorization: string, body: unknown) {
    return this.request(
      '/admin/secretaria-teacher-replication/reconcile',
      authorization,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  private async request(path: string, authorization: string, init: RequestInit = {}) {
    if (!authorization?.startsWith('Bearer ')) {
      throw new ForbiddenException('No se pudo reenviar la sesión administrativa.');
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      });
    } catch {
      throw new ServiceUnavailableException(
        'MW Panel no está disponible temporalmente. No se ha modificado ningún enlace.',
      );
    }

    const payload = await response.json().catch(() => ({}));
    if (response.ok) return payload;

    if (response.status === 401 || response.status === 403) {
      throw new ForbiddenException(
        'La cuenta necesita permiso de administración también en MW Panel.',
      );
    }
    if (response.status >= 500) {
      throw new ServiceUnavailableException(
        'MW Panel no pudo completar la operación. No se aplicaron cambios parciales.',
      );
    }
    const message =
      typeof payload?.message === 'string'
        ? payload.message
        : 'La solicitud de réplica no es válida.';
    throw new HttpException({ message }, response.status);
  }
}
