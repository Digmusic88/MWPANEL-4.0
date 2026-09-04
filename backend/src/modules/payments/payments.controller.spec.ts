import { PaymentsController } from './payments.controller';

describe('PaymentsController reservation matrix', () => {
  it('incluye preinscritos y deriva la aplicación de matrícula de la tarifa o del recibo real', async () => {
    const ds = { query: jest.fn() };
    ds.query
      .mockResolvedValueOnce([{ start_date: '2026-07-01' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const controller = new PaymentsController(ds as any);
    await controller.matrix('da605a00-7822-476a-952f-719c2f407b19');
    const studentsSql = ds.query.mock.calls[1][0];
    expect(studentsSql).toMatch(/e\.status IN \('matriculado','preinscrito'\)/);
    expect(studentsSql).toMatch(/EXISTS \(SELECT 1 FROM secretaria\.charges c/);
    expect(studentsSql).toMatch(/sv\.code='APOYO'/);
    expect(studentsSql).toMatch(/fn_resolve_concept_fee\(e\.id,'matricula'\) > 0/);
  });

  it('informa de preinscritos sin tarifa después de generar reservas', async () => {
    const ds = { query: jest.fn() };
    ds.query.mockResolvedValueOnce([{ id: 'charge' }]).mockResolvedValueOnce([{ withoutFee: '2', alreadyGenerated: '4' }]);
    const controller = new PaymentsController(ds as any);
    const result = await controller.generateReservations({
      academicYearId: 'da605a00-7822-476a-952f-719c2f407b19',
    });
    expect(result).toEqual({ generated: 1, withoutFee: 2, alreadyGenerated: 4 });
  });
});
