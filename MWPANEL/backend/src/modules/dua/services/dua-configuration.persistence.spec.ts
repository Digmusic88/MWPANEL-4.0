import { DuaService } from './dua.service';

describe('DuaService user configuration persistence', () => {
  const profileRepository = {} as any;
  const accommodationRepository = {} as any;
  const effectivenessRepository = {} as any;
  let stored: any;
  let configurationRepository: any;
  let service: DuaService;

  beforeEach(() => {
    stored = null;
    configurationRepository = {
      findOne: jest.fn(async () => stored),
      create: jest.fn((value: any) => ({ id: 'config-id', ...value })),
      save: jest.fn(async (value: any) => {
        stored = { ...value, updatedAt: new Date('2026-07-29T12:00:00Z') };
        return stored;
      }),
      delete: jest.fn(async () => {
        stored = null;
        return { affected: 1 };
      }),
    };
    service = new DuaService(
      profileRepository,
      accommodationRepository,
      effectivenessRepository,
      configurationRepository,
    );
  });

  it('persists valid preferences and computes permissions from the real role', async () => {
    const updated = await service.updateConfiguration('user-id', 'teacher', {
      dashboard: { showCharts: false, refreshInterval: 5 },
      display: { theme: 'dark' },
      permissions: { canDeleteProfiles: true },
      unknown: { enabled: true },
    });

    expect(configurationRepository.save).toHaveBeenCalledTimes(1);
    expect(stored.configuration.dashboard.refreshInterval).toBe(10);
    expect(stored.configuration.display.theme).toBe('dark');
    expect(stored.configuration).not.toHaveProperty('permissions');
    expect(stored.configuration).not.toHaveProperty('unknown');
    expect(updated.dashboard.showCharts).toBe(false);
    expect(updated.permissions.canDeleteProfiles).toBe(false);
    expect(updated.permissions.canEditProfiles).toBe(true);
  });

  it('deletes persisted preferences when resetting', async () => {
    await service.updateConfiguration('admin-id', 'admin', {
      display: { compactMode: true },
    });

    const reset = await service.resetConfiguration('admin-id', 'admin');

    expect(configurationRepository.delete).toHaveBeenCalledWith({ userId: 'admin-id' });
    expect(reset.display.compactMode).toBe(false);
    expect(reset.permissions.canDeleteProfiles).toBe(true);
  });
});
