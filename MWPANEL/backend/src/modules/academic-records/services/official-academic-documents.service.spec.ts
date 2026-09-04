import { BadRequestException } from '@nestjs/common';
import { OfficialAcademicDocumentsService } from './official-academic-documents.service';
import { AcademicDocumentStatus, AcademicDocumentType } from '../entities/academic-document.entity';

describe('OfficialAcademicDocumentsService', () => {
  const docs: any = { findOne: jest.fn(), find: jest.fn(), create: (x: any) => x, save: jest.fn(async (x) => x) };
  const records: any = { findOne: jest.fn() };
  const sessions: any = { find: jest.fn().mockResolvedValue([]) };
  const rules: any = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn(), create: (x: any) => x, save: jest.fn(async (x) => ({ id: 'rule-1', ...x })) };
  const governance: any = { appendAudit: jest.fn().mockResolvedValue({}) };
  const service = new OfficialAcademicDocumentsService(docs, records, sessions, rules, governance);

  it('proyecta Primaria/ESO con escala oficial y conserva el valor interno', async () => {
    const snapshot = await (service as any).makeSnapshot({ studentId: 's1', academicYearId: 'y1', academicYear: '2026-2027', student: { user: { profile: {} }, educationalLevel: { name: 'ESO' } }, entries: [{ title: 'Lengua', numericValue: 72 }], competencies: null }, [], { curricularRegulation: 'OF 53/2023' });
    expect(snapshot.results[0]).toMatchObject({ internalValue: 72, officialValue: 'NT', conversionVersion: 'navarra-default-2026.1' });
  });

  it('proyecta Bachillerato a 0–10 entero y usa NP si no existe nota', async () => {
    const base: any = { studentId: 's1', academicYearId: 'y1', academicYear: '2026-2027', student: { user: { profile: {} }, educationalLevel: { name: 'Bachillerato' } }, entries: [{ title: 'Historia', numericValue: 86 }, { title: 'Física', numericValue: null }] };
    const snapshot = await (service as any).makeSnapshot(base, [], { curricularRegulation: 'OF 45/2023' });
    expect(snapshot.results.map((x: any) => x.officialValue)).toEqual(['9', 'NP']);
  });

  it('no finaliza sin firma previa', async () => {
    docs.findOne.mockResolvedValue({ id: 'd1', status: AcademicDocumentStatus.PENDING_SIGNATURES, signatures: [] });
    await expect(service.finalize('d1', { id: 'admin' }, 'Aprobación')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige destino y fecha para un traslado', async () => {
    await expect(service.create({ academicRecordId: 'r1', type: AcademicDocumentType.TRANSFER_REPORT, curricularRegulation: 'RD 217/2022' }, { id: 'admin' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('separa las actas colegiadas de los documentos individuales', async () => {
    await expect(service.create({
      academicRecordId: 'r1',
      type: AcademicDocumentType.EVALUATION_MINUTES,
      curricularRegulation: 'RD 217/2022',
    }, { id: 'admin' })).rejects.toThrow('documentos colegiados de grupo');
  });
});
