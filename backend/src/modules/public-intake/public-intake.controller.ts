import {
  Controller,
  Post,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { PublicIntakeGuard } from './public-intake.guard';
import {
  PublicIntakeService,
  PreinscripcionPayload,
  IntakeFiles,
  HijoFiles,
} from './public-intake.service';

/** Campos indexados por hijo: `foto_0`, `tarjetaSanitaria_1`, `dni_2`, etc.
 *  (ver mundoworld-web src/lib/secretaria-handoff.ts). El PDF de inscripción
 *  viaja sin índice (`pdf`) y se asocia siempre al primer hijo. */
const HIJO_FIELD_RE = /^(foto|tarjetaSanitaria|dni)_(\d+)$/;

@Controller('secretaria/public')
export class PublicIntakeController {
  constructor(private readonly svc: PublicIntakeService) {}

  /**
   * POST /api/secretaria/public/preinscripcion
   * Público (sin SecretariaAuthGuard). Protegido por PublicIntakeGuard
   * (cabecera X-Preinscripcion-Key + rate-limit) y honeypot `website`.
   * multipart/form-data (MULTI-HIJO):
   *   - payload: string JSON ({ familia, hijos: [...], firma, webRef })
   *   - website: honeypot (debe llegar vacío)
   *   - foto_<i>, tarjetaSanitaria_<i>, dni_<i>: ficheros opcionales por hijo
   *   - pdf: PDF de inscripción generado por la web, opcional (va al primer hijo)
   */
  @Post('preinscripcion')
  @UseGuards(PublicIntakeGuard)
  @UseInterceptors(
    AnyFilesInterceptor({
      // Margen generoso: hasta ~12 hijos con foto+tarjeta+dni + el pdf.
      limits: { fileSize: 10 * 1024 * 1024, files: 40, fields: 4, fieldSize: 2 * 1024 * 1024, parts: 44 },
    }),
  )
  async preinscripcion(
    @UploadedFiles() uploaded: any[] | undefined,
    @Body() body: { payload?: string; website?: string },
  ) {
    // Honeypot: los bots rellenan campos ocultos; los humanos lo dejan vacío.
    if (body?.website && String(body.website).trim() !== '') {
      throw new BadRequestException('Solicitud rechazada');
    }
    if (!body?.payload) {
      throw new BadRequestException('Falta el campo payload');
    }
    let payload: PreinscripcionPayload;
    try {
      payload = JSON.parse(body.payload);
    } catch {
      throw new BadRequestException('El campo payload no es un JSON válido');
    }

    // Agrupar los ficheros dinámicos foto_<i>/tarjetaSanitaria_<i>/dni_<i> por
    // hijo (mismo índice que payload.hijos); el pdf (sin índice) va aparte.
    const byHijo: HijoFiles[] = [];
    let pdf: any = undefined;
    for (const f of uploaded || []) {
      if (f.fieldname === 'pdf') {
        pdf = f;
        continue;
      }
      const match = HIJO_FIELD_RE.exec(f.fieldname);
      if (!match) continue; // campo desconocido: se ignora con seguridad
      const [, kind, idxStr] = match;
      const idx = Number(idxStr);
      if (!byHijo[idx]) byHijo[idx] = {};
      (byHijo[idx] as any)[kind] = f;
    }
    // Rellenar huecos (p.ej. si el hijo #0 no trae ningún fichero) para que el
    // índice del array coincida siempre con el de payload.hijos.
    for (let i = 0; i < byHijo.length; i++) {
      if (!byHijo[i]) byHijo[i] = {};
    }

    const files: IntakeFiles = { byHijo, pdf };
    return this.svc.createPreinscripcion(payload, files);
  }
}
