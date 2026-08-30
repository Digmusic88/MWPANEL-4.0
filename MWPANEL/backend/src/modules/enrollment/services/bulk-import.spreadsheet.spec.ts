import * as ExcelJS from 'exceljs';
import { BulkImportService } from './bulk-import.service';

describe('BulkImportService secure spreadsheet handling', () => {
  const educationalLevelsRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 'primary-from-database', code: 'PRIMARIA' }),
  };
  const service = new BulkImportService(
    {} as any,
    {} as any,
    educationalLevelsRepository as any,
    {} as any,
    {} as any,
    {} as any,
  );

  it('interpreta CSV con separador español sin SheetJS', async () => {
    const csv = [
      'Nombre del Estudiante;Apellidos del Estudiante;Email del Estudiante',
      'Lucía;Pérez;lucia@example.test',
    ].join('\n');

    const rows = await (service as any).parseFile({
      mimetype: 'text/csv',
      originalname: 'alumnos.csv',
      buffer: Buffer.from(csv, 'utf8'),
    });

    expect(rows).toEqual([expect.objectContaining({
      studentFirstName: 'Lucía',
      studentLastName: 'Pérez',
      studentEmail: 'lucia@example.test',
    })]);
  });

  it('genera una plantilla simplificada XLSX válida', async () => {
    const buffer = await service.generateSimplifiedTemplate();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK');
    expect(workbook.getWorksheet('Datos Simplificados')).toBeDefined();
    expect(workbook.getWorksheet('Instrucciones')).toBeDefined();
    const values = workbook.getWorksheet('Datos Simplificados')!
      .getSheetValues()
      .flat(Infinity)
      .filter(Boolean)
      .join(' ');
    expect(values).not.toMatch(/password123|mipassword|luispass/i);
  });

  it('genera contraseñas distintas y robustas cuando la plantilla completa las deja vacías', async () => {
    const row: any = {
      studentFirstName: 'Lucía',
      studentLastName: 'Pérez',
      studentEmail: 'lucia@correo.es',
      primaryFirstName: 'Laura',
      primaryEmail: 'laura@correo.es',
      primaryPhone: '600000000',
      educationalLevelId: 'Primaria',
      relationshipToPrimary: 'madre',
    };
    const transformed = await (service as any).validateAndTransformRow(
      row,
      2,
      [{ id: 'level-id', name: 'Primaria' }],
      [],
    );

    expect(transformed.studentPassword).toMatch(/^Mw![A-Za-z0-9_-]{12}$/);
    expect(transformed.primaryPassword).toMatch(/^Mw![A-Za-z0-9_-]{12}$/);
    expect(transformed.studentPassword).not.toBe(transformed.primaryPassword);
  });

  it('impide importar sin querer las filas de ejemplo de la plantilla', async () => {
    const row: any = {
      studentFirstName: 'Sofia',
      studentLastName: 'Martínez',
      studentEmail: 'sofia.martinez@ejemplo.com',
      primaryFirstName: 'Carmen',
      primaryEmail: 'carmen.rodriguez@ejemplo.com',
      primaryPhone: '600000000',
      educationalLevelId: 'Primaria',
      relationshipToPrimary: 'madre',
    };

    await expect((service as any).validateAndTransformRow(
      row,
      2,
      [{ id: 'level-id', name: 'Primaria' }],
      [],
    )).rejects.toThrow(/fila de ejemplo/i);
  });

  it('resuelve el nivel simplificado desde base de datos y no inventa teléfonos o fechas', async () => {
    const dto = await (service as any).convertSimplifiedToEnrollmentDto({
      studentFirstName: 'Lucía',
      studentLastName: 'Pérez',
      studentEmail: 'lucia@example.test',
      primaryFirstName: 'Laura',
      primaryLastName: 'Pérez',
      primaryEmail: 'laura@example.test',
    }, {
      studentPassword: 'segura123',
      primaryPassword: 'segura456',
    });

    expect(dto.student.educationalLevelId).toBe('primary-from-database');
    expect(dto.student.birthDate).toBeUndefined();
    expect(dto.family.primaryContact.phone).toBeUndefined();
  });
});
