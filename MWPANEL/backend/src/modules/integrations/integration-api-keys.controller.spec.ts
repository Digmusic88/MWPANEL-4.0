import { IntegrationApiKeysController } from './integration-api-keys.controller';

describe('IntegrationApiKeysController', () => {
  const now = new Date('2026-08-30T10:00:00.000Z');
  const metadata = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Hermes del portátil',
    purpose: 'hermes',
    keyPrefix: 'mwpk_v1_11111111-1111-4111-8111-111111111111_',
    scopes: ['teacher_panel:read'],
    createdByPlatform: 'mwpanel',
    createdAt: now,
    lastUsedAt: null,
    lastUsedPlatform: null,
    expiresAt: null,
    revokedAt: null,
    active: true,
  };

  const service = {
    listForTeacher: jest.fn(),
    createForTeacher: jest.fn(),
    revokeForTeacher: jest.fn(),
  };
  const controller = new IntegrationApiKeysController(service as any);
  const request = { user: { sub: '22222222-2222-4222-8222-222222222222' } };

  beforeEach(() => jest.clearAllMocks());

  it('returns only the public list contract', async () => {
    service.listForTeacher.mockResolvedValue([
      { ...metadata, secretHash: 'never-serialize' },
    ]);

    await expect(controller.list(request)).resolves.toEqual({
      data: [
        {
          id: metadata.id,
          name: metadata.name,
          prefix: metadata.keyPrefix,
          scopes: metadata.scopes,
          createdAt: now,
          lastUsedAt: null,
          expiresAt: null,
          revokedAt: null,
        },
      ],
    });
  });

  it('returns the raw key once and projects its metadata safely', async () => {
    service.createForTeacher.mockResolvedValue({
      ...metadata,
      apiKey: 'mwpk_v1_11111111-1111-4111-8111-111111111111_secret',
      secretHash: 'never-serialize',
    });

    const response = await controller.create(request, { name: metadata.name });

    expect(response.apiKey).toContain('mwpk_v1_');
    expect(response.key).not.toHaveProperty('secretHash');
    expect(response.key).not.toHaveProperty('keyPrefix');
    expect(service.createForTeacher).toHaveBeenCalledWith(request.user.sub, {
      name: metadata.name,
    });
  });

  it('rejects persistent key management during admin impersonation', async () => {
    const impersonatedRequest = {
      user: { ...request.user, impersonatedBy: 'admin-user-id' },
    };

    await expect(controller.list(impersonatedRequest)).rejects.toThrow(
      'durante una impersonación'
    );
    await expect(
      controller.create(impersonatedRequest, { name: metadata.name })
    ).rejects.toThrow('durante una impersonación');
  });
});
