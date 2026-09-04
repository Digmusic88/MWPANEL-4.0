import {
  assertSepaCollectionLeadTime,
  buildPain008Xml,
  isValidIban,
  isValidSpanishCreditorId,
  minimumSepaCollectionDate,
  validateCreditorSettings,
  validateMandate,
} from './sepa.helpers';

const settings = {
  creditorName: 'Mundo & World School',
  creditorIban: 'ES91 2100 0418 4502 0005 1332',
  creditorBic: 'CAIXESBBXXX',
  creditorId: 'ES97ZZZB12345678',
};

const items = [
  {
    amount: 40,
    endToEndRef: 'batch-family-1',
    sequenceType: 'FRST' as const,
    mandateRef: 'MANDATO-1',
    mandateDate: '2026-08-01',
    holderName: 'Familia Uno',
    iban: 'ES9121000418450200051332',
    familyName: 'Familia Uno',
  },
  {
    amount: 68.5,
    endToEndRef: 'batch-family-2',
    sequenceType: 'RCUR' as const,
    mandateRef: 'MANDATO-2',
    mandateDate: '2025-09-01',
    iban: 'ES9121000418450200051332',
    familyName: 'Familia Dos',
  },
];

describe('SEPA pain.008 helpers', () => {
  it('valida IBAN por mod-97 y normaliza la configuración española', () => {
    expect(isValidIban(settings.creditorIban)).toBe(true);
    expect(isValidIban('ES9121000418450200051333')).toBe(false);
    expect(isValidSpanishCreditorId(settings.creditorId)).toBe(true);
    expect(isValidSpanishCreditorId('ES12ZZZB12345678')).toBe(false);
    expect(validateCreditorSettings(settings)).toEqual({
      ...settings,
      creditorName: 'Mundo & World School',
      creditorIban: 'ES9121000418450200051332',
    });
  });

  it('genera XML determinista, escapa texto y separa FRST de RCUR', () => {
    const batch = {
      id: '12345678-1234-1234-1234-123456789abc',
      chargeDate: '2026-09-10',
      createdAt: '2026-09-03T10:30:00Z',
      conceptTemplate: 'Cuota <septiembre>',
    };
    const first = buildPain008Xml(batch, settings, items);
    const second = buildPain008Xml(batch, settings, items);
    expect(second).toBe(first);
    expect(first).toContain('pain.008.001.08');
    expect(first).toContain('<BICFI>CAIXESBBXXX</BICFI>');
    expect(first).not.toContain('<BIC>');
    expect(first).toContain('<NbOfTxs>2</NbOfTxs>');
    expect(first).toContain('<CtrlSum>108.50</CtrlSum>');
    expect(first).toContain('<SeqTp>FRST</SeqTp>');
    expect(first).toContain('<SeqTp>RCUR</SeqTp>');
    expect(first).toContain('Mundo &amp; World School');
    expect(first).toContain('Cuota &lt;septiembre&gt;');
  });

  it('rechaza importes no positivos, mandatos incompletos e identificadores inválidos', () => {
    expect(() => buildPain008Xml(
      { id: 'batch', chargeDate: '2026-09-10', createdAt: '2026-09-03T10:30:00Z' },
      settings,
      [{ ...items[0], amount: 0 }],
    )).toThrow('importe positivo');
    expect(() => buildPain008Xml(
      { id: 'batch', chargeDate: '2026-09-10', createdAt: '2026-09-03T10:30:00Z' },
      settings,
      [{ ...items[0], mandateRef: '' }],
    )).toThrow('referencia de mandato');
    expect(() => validateCreditorSettings({ ...settings, creditorId: 'NO-VALIDO' }))
      .toThrow('formato español válido');
  });

  it('calcula los tres días hábiles TARGET y rechaza fechas de cobro demasiado próximas', () => {
    const friday = new Date('2026-09-04T10:00:00Z');
    expect(minimumSepaCollectionDate(friday)).toBe('2026-09-09');
    expect(() => assertSepaCollectionLeadTime('2026-09-08', friday)).toThrow('3 días hábiles');
    expect(assertSepaCollectionLeadTime('2026-09-09', friday)).toBe('2026-09-09');

    const beforeGoodFriday = new Date('2027-03-24T10:00:00Z');
    expect(minimumSepaCollectionDate(beforeGoodFriday)).toBe('2027-03-31');
  });

  it('exige una referencia y fecha reales para el mandato', () => {
    const now = new Date('2026-09-04T10:00:00Z');
    expect(validateMandate(' MANDATO-1 ', '2026-09-01', now)).toEqual({
      reference: 'MANDATO-1', signedAt: '2026-09-01',
    });
    expect(() => validateMandate('', '2026-09-01', now)).toThrow('obligatorio');
    expect(() => validateMandate('/MANDATO', '2026-09-01', now)).toThrow('no puede empezar');
    expect(() => validateMandate('MANDATO', '2026-09-05', now)).toThrow('futura');
  });
});
