import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { InscriptionController } from './inscription.controller';
import { InscriptionPdfError } from './inscription-pdf.parser';
import { InscriptionService } from './inscription.service';

function controllerThrowing(error: Error): InscriptionController {
  const service = {
    preview: async () => { throw error; },
  } as unknown as InscriptionService;
  return new InscriptionController(service);
}

test('una ficha de la pasarela web devuelve orientación normal sin error HTTP', async () => {
  const controller = controllerThrowing(new InscriptionPdfError('WEB_INTAKE_PDF', 'Revisar desde el aviso web'));
  const result = await controller.preview({ buffer: Buffer.from('pdf') });
  assert.deepEqual(result, {
    code: 'WEB_INTAKE_PDF',
    action: 'REVIEW_WEB_INTAKE',
    message: 'Revisar desde el aviso web',
  });
});

test('un PDF incompatible conserva código estable y respuesta 400', async () => {
  const controller = controllerThrowing(new InscriptionPdfError('PDF_INCOMPATIBLE', 'Plantilla incompatible'));
  await assert.rejects(
    () => controller.preview({ buffer: Buffer.from('pdf') }),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      assert.deepEqual(error.getResponse(), {
        statusCode: 400,
        code: 'PDF_INCOMPATIBLE',
        message: 'Plantilla incompatible',
      });
      return true;
    },
  );
});
