import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../apiClient';
import { usersApi } from '../usersService';

vi.mock('../apiClient', () => ({
  default: { delete: vi.fn() },
}));

describe('usersApi profile photo deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.delete as any).mockResolvedValue({
      data: { message: 'Foto eliminada', avatarUrl: null },
    });
  });

  it('elimina la foto del usuario autenticado', async () => {
    await expect(usersApi.deleteMyPhoto()).resolves.toMatchObject({ avatarUrl: null });
    expect(api.delete).toHaveBeenCalledWith('/users/profile/me/photo');
  });

  it('usa el endpoint administrativo para otro usuario', async () => {
    await usersApi.deleteUserPhoto('user-1');
    expect(api.delete).toHaveBeenCalledWith('/users/user-1/photo');
  });
});
