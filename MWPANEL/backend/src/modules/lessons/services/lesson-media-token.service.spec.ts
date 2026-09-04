import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LessonMediaTokenService } from './lesson-media-token.service';

describe('LessonMediaTokenService', () => {
  const service = new LessonMediaTokenService({
    get: () => 'a-secure-test-secret-with-more-than-32-characters',
  } as unknown as ConfigService);

  it('issues and validates a scoped media token', () => {
    const issued = service.issue('resource-1', 'user-1');
    expect(service.verify(issued.token, 'resource-1')).toMatchObject({ resourceId: 'resource-1', userId: 'user-1' });
  });

  it('rejects a token for a different resource', () => {
    const issued = service.issue('resource-1', 'user-1');
    expect(() => service.verify(issued.token, 'resource-2')).toThrow(UnauthorizedException);
  });

  it('rejects tampered and expired tokens', () => {
    const issued = service.issue('resource-1', 'user-1', -1);
    expect(() => service.verify(issued.token, 'resource-1')).toThrow(UnauthorizedException);
    expect(() => service.verify(`${issued.token}x`, 'resource-1')).toThrow(UnauthorizedException);
  });
});
