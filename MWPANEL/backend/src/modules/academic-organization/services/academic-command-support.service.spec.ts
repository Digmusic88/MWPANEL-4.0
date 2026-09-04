import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  AcademicCommandSupportService,
  hashAcademicPayload,
  normalizeAcademicReason,
} from './academic-command-support.service';

describe('AcademicCommandSupportService', () => {
  const service = new AcademicCommandSupportService();

  it('genera el mismo hash para objetos equivalentes sin depender del orden de claves', () => {
    expect(hashAcademicPayload({ b: 2, a: { d: 4, c: 3 } })).toBe(
      hashAcademicPayload({ a: { c: 3, d: 4 }, b: 2 })
    );
  });

  it('normaliza el motivo y rechaza contenido vacío tras recortarlo', () => {
    expect(normalizeAcademicReason('  Alta ordinaria del horario  ')).toBe(
      'Alta ordinaria del horario'
    );
    expect(() => normalizeAcademicReason('            ')).toThrow(
      BadRequestException
    );
  });

  it('adquiere bloqueos en orden estable, sin duplicados', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) } as any;
    await service.lockResources(manager, [
      'student:z',
      'group:a',
      'student:z',
      'classroom:a',
    ]);
    expect(manager.query.mock.calls.map((call: any[]) => call[1][0])).toEqual([
      'academic:classroom:a',
      'academic:group:a',
      'academic:student:z',
    ]);
  });

  it('reproduce una respuesta completada y rechaza reutilizar la clave con otros datos', async () => {
    const request = { groupId: 'g1' };
    const manager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            id: 'idem-1',
            requestHash: hashAcademicPayload(request),
            status: 'completed',
            response: { ok: true },
          },
        ]),
    } as any;
    await expect(
      service.beginIdempotent(manager, 'actor', 'command', '12345678', request)
    ).resolves.toEqual(expect.objectContaining({ replay: { ok: true } }));

    const mismatchManager = {
      query: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { id: 'idem-1', requestHash: 'different', status: 'completed' },
        ]),
    } as any;
    await expect(
      service.beginIdempotent(
        mismatchManager,
        'actor',
        'command',
        '12345678',
        request
      )
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
