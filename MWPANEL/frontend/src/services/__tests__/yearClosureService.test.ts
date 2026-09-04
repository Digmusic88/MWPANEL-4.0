import { beforeEach, describe, expect, it, vi } from 'vitest';

const { enableClosure, disableClosure } = vi.hoisted(() => ({
  enableClosure: vi.fn(),
  disableClosure: vi.fn(),
}));

vi.mock('../closureApi', () => ({
  enableClosure,
  disableClosure,
}));

vi.mock('../apiClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

import { yearClosureService } from '../yearClosureService';

describe('yearClosureService', () => {
  beforeEach(() => {
    enableClosure.mockReset();
    disableClosure.mockReset();
  });

  it('mantiene abierta la organización docente al activar el cierre', async () => {
    enableClosure.mockResolvedValue(undefined);

    await yearClosureService.enableClosureLockdown();

    expect(enableClosure).toHaveBeenCalledWith({
      allowedSectionsByRole: {
        teacher: ['perfil', 'organizacion_docente'],
        student: ['perfil'],
        family: ['perfil'],
      },
      message:
        'Cierre de curso en proceso. Algunas secciones están temporalmente bloqueadas.',
    });
  });
});
