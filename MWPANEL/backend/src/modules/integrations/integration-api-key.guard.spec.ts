import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateIntegrationApiKey } from './api-key.codec';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';

function contextFor(request: any): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: jest.fn(),
      getNext: jest.fn(),
    }),
  } as any;
}

describe('IntegrationApiKeyGuard', () => {
  const principal = {
    id: '11111111-1111-4111-8111-111111111111',
    authType: 'api_key',
  };
  let service: any;
  let guard: IntegrationApiKeyGuard;

  beforeEach(() => {
    service = { authenticate: jest.fn().mockResolvedValue(principal) };
    guard = new IntegrationApiKeyGuard(service);
  });

  it('authenticates a GET and attaches the principal to the request', async () => {
    const raw = generateIntegrationApiKey().raw;
    const request = { method: 'GET', headers: { 'x-api-key': raw } };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(service.authenticate).toHaveBeenCalledWith(raw);
    expect(request).toMatchObject({
      user: principal,
      integrationPrincipal: principal,
    });
  });

  it('rejects requests without a credential', async () => {
    const request = { method: 'GET', headers: {} };
    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException
    );
  });

  it('rejects two different credentials instead of choosing one', async () => {
    const request = {
      method: 'GET',
      headers: {
        'x-api-key': generateIntegrationApiKey().raw,
        authorization: `Bearer ${generateIntegrationApiKey().raw}`,
      },
    };
    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      UnauthorizedException
    );
    expect(service.authenticate).not.toHaveBeenCalled();
  });

  it('prevents an API key from authorizing writes', async () => {
    const request = {
      method: 'POST',
      headers: { 'x-api-key': generateIntegrationApiKey().raw },
    };
    await expect(guard.canActivate(contextFor(request))).rejects.toBeInstanceOf(
      ForbiddenException
    );
    expect(service.authenticate).not.toHaveBeenCalled();
  });
});
