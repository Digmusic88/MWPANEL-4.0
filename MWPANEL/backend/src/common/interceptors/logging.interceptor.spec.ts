import { lastValueFrom, of, throwError } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';

describe('LoggingInterceptor privacy', () => {
  const build = (responseStatus = 200) => {
    const logger = {
      setContext: jest.fn(),
      http: jest.fn(),
      error: jest.fn(),
      security: jest.fn(),
      performance: jest.fn(),
    };
    const interceptor = new LoggingInterceptor(logger as any);
    const request = {
      method: 'POST',
      route: { path: '/students/:studentId' },
      baseUrl: '/api',
      path: '/api/students/private-student-id',
      body: { firstName: 'Nombre privado', observation: 'Dato académico' },
      query: { search: 'Alumno privado' },
      params: { studentId: 'private-student-id' },
      user: { id: 'private-user-id', role: 'teacher' },
    };
    const response = { statusCode: responseStatus, get: jest.fn().mockReturnValue(undefined) };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    };
    return { interceptor, logger, context };
  };

  it('logs the route template without body, query, params or actor identifiers', async () => {
    const { interceptor, logger, context } = build();

    await lastValueFrom(interceptor.intercept(context as any, {
      handle: () => of({ firstName: 'Nombre privado' }),
    } as any));

    const serialized = JSON.stringify(logger.http.mock.calls);
    expect(serialized).toContain('/api/students/:studentId');
    expect(serialized).not.toContain('private-student-id');
    expect(serialized).not.toContain('private-user-id');
    expect(serialized).not.toContain('Nombre privado');
    expect(serialized).not.toContain('Dato académico');
  });

  it('records an access denial without persisting the exception message', async () => {
    const { interceptor, logger, context } = build(403);
    const error = Object.assign(new Error('Alumno privado fuera de alcance'), { status: 403 });

    await expect(lastValueFrom(interceptor.intercept(context as any, {
      handle: () => throwError(() => error),
    } as any))).rejects.toThrow();

    const serialized = JSON.stringify([
      logger.error.mock.calls,
      logger.security.mock.calls,
    ]);
    expect(serialized).not.toContain('Alumno privado fuera de alcance');
    expect(serialized).toContain('Access denied');
  });
});
