import { test } from 'node:test';
import assert from 'node:assert/strict';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import { LEGACY_FIELD_RECTS, LEGACY_TEMPLATE } from './inscription-pdf.layout';
import { InscriptionPdfError, parseInscriptionPdf } from './inscription-pdf.parser';

async function makeAcroFormPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const pages = Array.from({ length: LEGACY_TEMPLATE.pages }, () =>
    doc.addPage([LEGACY_TEMPLATE.pageSize.width, LEGACY_TEMPLATE.pageSize.height]),
  );
  const form = doc.getForm();
  for (const [name, [pageIndex, x, y, width, height]] of Object.entries(LEGACY_FIELD_RECTS)) {
    const field = form.createTextField(name);
    field.addToPage(pages[pageIndex], { x, y, width, height, borderWidth: 0 });
  }
  form.getTextField('NOMBRERow1').setText('Lucia');
  form.getTextField('PRIMER APELLIDORow1').setText('Prueba');
  return Buffer.from(await doc.save());
}

async function makeFlattenedLegacyPdf(
  withValues: boolean,
  rotation = 0,
  pageScale = 1,
  translation = 0,
  cropOffset = 0,
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = Array.from({ length: LEGACY_TEMPLATE.pages }, () =>
    doc.addPage([LEGACY_TEMPLATE.pageSize.width, LEGACY_TEMPLATE.pageSize.height]),
  );
  if (rotation) pages.forEach((page) => page.setRotation(degrees(rotation)));
  if (pageScale !== 1) {
    pages.forEach((page) => page.setSize(
      LEGACY_TEMPLATE.pageSize.width * pageScale,
      LEGACY_TEMPLATE.pageSize.height * pageScale,
    ));
  }

  LEGACY_TEMPLATE.textMarkersByPage.forEach((markers, pageIndex) => {
    markers.forEach((marker, markerIndex) => {
      pages[pageIndex].drawText(marker, { x: 20, y: 810 - markerIndex * 16, size: 9, font });
    });
  });
  LEGACY_TEMPLATE.layoutAnchors.forEach((anchor) => {
    pages[anchor.page].drawText(anchor.text, { x: anchor.x, y: anchor.y, size: 10, font });
  });

  if (withValues) {
    const values: Record<string, string> = {
      NOMBRERow1: 'Lucia',
      'PRIMER APELLIDORow1': 'Prueba',
      'SEGUNDO APELLIDORow1': '12345678Z',
      'DÍALUGAR Y FECHA DE NACIMIENTO': '7',
      'MESLUGAR Y FECHA DE NACIMIENTO': '3',
      'AÑOLUGAR Y FECHA DE NACIMIENTO': '2018',
    };
    for (const [name, value] of Object.entries(values)) {
      const [pageIndex, x, y] = LEGACY_FIELD_RECTS[name];
      pages[pageIndex].drawText(value, { x: x + 4, y: y + 4, size: 10, font });
    }
  }
  if (translation) pages.forEach((page) => page.translateContent(translation, translation));
  if (cropOffset) {
    pages.forEach((page) => page.setCropBox(
      cropOffset,
      cropOffset,
      LEGACY_TEMPLATE.pageSize.width,
      LEGACY_TEMPLATE.pageSize.height,
    ));
  }
  return Buffer.from(await doc.save());
}

async function makeTextPdf(text: string, pagesCount = 1, addUnknownField = false): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = Array.from({ length: pagesCount }, () => doc.addPage());
  pages[0].drawText(text, { x: 30, y: 750, size: 12, font });
  if (addUnknownField) {
    doc.getForm().createTextField('Signature1').addToPage(pages[0], {
      x: 30,
      y: 30,
      width: 100,
      height: 20,
    });
  }
  return Buffer.from(await doc.save());
}

async function errorCode(buffer: Buffer): Promise<string | undefined> {
  try {
    await parseInscriptionPdf(buffer);
    return undefined;
  } catch (error) {
    assert.ok(error instanceof InscriptionPdfError);
    return error.code;
  }
}

test('importa la plantilla AcroForm antigua por sus campos conocidos', async () => {
  const result = await parseInscriptionPdf(await makeAcroFormPdf());
  assert.equal(result.mode, 'acroform');
  assert.equal(result.fields.NOMBRERow1, 'Lucia');
  assert.equal(result.fields['PRIMER APELLIDORow1'], 'Prueba');
});

test('recupera por coordenadas una plantilla digital aplanada', async () => {
  const result = await parseInscriptionPdf(await makeFlattenedLegacyPdf(true));
  assert.equal(result.mode, 'flattened');
  assert.equal(result.fields.NOMBRERow1, 'Lucia');
  assert.equal(result.fields['PRIMER APELLIDORow1'], 'Prueba');
  assert.equal(result.fields['SEGUNDO APELLIDORow1'], '12345678Z');
  assert.equal(result.fields['AÑOLUGAR Y FECHA DE NACIMIENTO'], '2018');
});

test('no confunde un formulario con solo firma con la plantilla antigua', async () => {
  const pdf = await makeTextPdf('FICHA DE PREINSCRIPCION - MUNDO WORLD SCHOOL', 5, true);
  assert.equal(await errorCode(pdf), 'WEB_INTAKE_PDF');
});

test('rechaza una plantilla compatible que no contiene datos', async () => {
  assert.equal(await errorCode(await makeFlattenedLegacyPdf(false)), 'PDF_NO_DATA');
});

test('rechaza una plantilla aplanada girada antes de extraer datos desplazados', async () => {
  assert.equal(await errorCode(await makeFlattenedLegacyPdf(true, 90)), 'PDF_INCOMPATIBLE');
});

test('rechaza un cambio de MediaBox que desalinearía las coordenadas de la plantilla', async () => {
  assert.equal(await errorCode(await makeFlattenedLegacyPdf(true, 0, 1.1)), 'PDF_INCOMPATIBLE');
});

test('rechaza contenido trasladado aunque mantenga A4 y orientación vertical', async () => {
  assert.equal(await errorCode(await makeFlattenedLegacyPdf(true, 0, 1, 2)), 'PDF_INCOMPATIBLE');
});

test('un CropBox no desplaza los campos porque PDF.js conserva coordenadas absolutas', async () => {
  const result = await parseInscriptionPdf(await makeFlattenedLegacyPdf(true, 0, 1, 0, 2));
  assert.equal(result.mode, 'flattened');
  assert.equal(result.fields.NOMBRERow1, 'Lucia');
  assert.equal(result.fields['AÑOLUGAR Y FECHA DE NACIMIENTO'], '2018');
});

test('distingue un PDF sin texto digital de una plantilla incompatible', async () => {
  const blank = await PDFDocument.create();
  blank.addPage();
  assert.equal(await errorCode(Buffer.from(await blank.save())), 'PDF_NO_TEXT');

  const unrelated = await makeTextPdf('Documento digital ajeno con suficiente texto legible');
  assert.equal(await errorCode(unrelated), 'PDF_INCOMPATIBLE');
});

test('devuelve PDF_INVALID para bytes corruptos', async () => {
  assert.equal(await errorCode(Buffer.from('esto no es un pdf')), 'PDF_INVALID');
});
