import { BadRequestException } from '@nestjs/common';
import { SepaController } from './sepa.controller';

function fixture() {
  const manager = { query: jest.fn() };
  const runner = {
    manager,
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
  };
  const ds = {
    query: jest.fn().mockResolvedValue([
      { key: 'creditor_name', value: 'Mundo World School' },
      { key: 'creditor_iban', value: 'ES9121000418450200051332' },
      { key: 'creditor_bic', value: 'CAIXESBBXXX' },
      { key: 'creditor_id', value: 'ES97ZZZB12345678' },
    ]),
    createQueryRunner: jest.fn(() => runner),
  };
  return { controller: new SepaController(ds as any), ds, runner, manager };
}

describe('SepaController hardening', () => {
  beforeAll(() => {
    process.env.SECRETARIA_CRYPTO_KEY = 'test-key';
  });

  it('selecciona solo cuentas familiares completas, importes positivos y bloquea los cargos', async () => {
    const { controller, manager, runner } = fixture();
    manager.query.mockResolvedValueOnce([]);
    const result = await controller.createBatch({
      academicYearId: 'da605a00-7822-476a-952f-719c2f407b19',
      chargeDate: '2099-09-10',
    } as any);
    expect(result.ok).toBe(false);
    const sql = manager.query.mock.calls[0][0];
    expect(sql).toMatch(/bk\.student_id IS NULL/);
    expect(sql).toMatch(/bk\.sepa_mandate_date IS NOT NULL/);
    expect(sql).toMatch(/c\.amount_due > 0/);
    expect(sql).toMatch(/c\.period IS NULL OR c\.period <= to_char/);
    expect(sql).toMatch(/c\.due_date IS NULL OR c\.due_date <=/);
    expect(sql).toMatch(/FOR UPDATE OF c SKIP LOCKED/);
    expect(runner.commitTransaction).toHaveBeenCalledTimes(1);
    expect(runner.rollbackTransaction).not.toHaveBeenCalled();
    expect(runner.release).toHaveBeenCalledTimes(1);
  });

  it('no permite eliminar un lote cuyo XML ya pudo enviarse', async () => {
    const { controller, manager, runner } = fixture();
    manager.query.mockResolvedValueOnce([{ status: 'generada' }]);
    await expect(controller.deleteBatch('batch-id')).rejects.toBeInstanceOf(BadRequestException);
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('no confirma cobros desde un borrador que no ha generado XML', async () => {
    const { controller, manager, runner } = fixture();
    manager.query.mockResolvedValueOnce([{ status: 'borrador', charge_date: '2099-09-10' }]);
    await expect(controller.confirmBatch('batch-id')).rejects.toBeInstanceOf(BadRequestException);
    expect(runner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('señala las cuentas activas con IBAN inválido o mandato incompleto sin revelar el IBAN', async () => {
    const { controller, ds } = fixture();
    ds.query.mockResolvedValueOnce([
      {
        id: 'account-1', familyId: 'family-1', familyName: 'Familia Uno', ibanLast4: '1333',
        holderName: 'Titular', mandateRef: 'MANDATO-1', mandateDate: '2026-08-01',
        iban: 'ES9121000418450200051333',
      },
      {
        id: 'account-2', familyId: 'family-2', familyName: 'Familia Dos', ibanLast4: '1332',
        holderName: null, mandateRef: null, mandateDate: null,
        iban: 'ES9121000418450200051332',
      },
    ]);
    const result = await controller.readiness();
    expect(result.invalidIbanCount).toBe(1);
    expect(result.incompleteMandateCount).toBe(1);
    expect(result.accounts).toHaveLength(2);
    expect(result.accounts[0]).not.toHaveProperty('iban');
  });

  it('permite corregir un IBAN familiar y vuelve a cifrar el valor normalizado', async () => {
    const { controller, ds } = fixture();
    ds.query
      .mockResolvedValueOnce([{ id: 'account-1', holderName: 'Titular', mandateRef: 'MANDATO-1', mandateDate: '2026-08-01' }])
      .mockResolvedValueOnce([]);
    const result = await controller.updateBankAccount('account-1', { iban: 'ES91 2100 0418 4502 0005 1332' });
    expect(result).toEqual({ ok: true, ibanLast4: '1332' });
    expect(ds.query.mock.calls[1][1]).toEqual([
      'account-1', 'ES9121000418450200051332', 'test-key', '1332', 'Titular', 'MANDATO-1', '2026-08-01',
    ]);
  });
});
