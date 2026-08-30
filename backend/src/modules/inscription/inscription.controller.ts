import { Controller, Post, UseGuards, UseInterceptors, UploadedFile, Body, BadRequestException, HttpCode } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SecretariaAuthGuard, Roles } from '../../common/secretaria-auth.guard';
import { InscriptionService } from './inscription.service';
import { InscriptionPdfError } from './inscription-pdf.parser';

@Controller('secretaria/inscription')
@UseGuards(SecretariaAuthGuard)
export class InscriptionController {
  constructor(private readonly svc: InscriptionService) {}

  @Post('preview')
  @HttpCode(200)
  @Roles('secretaria_admin', 'direccion')
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1 },
    fileFilter: (_req, file, callback) => {
      const accepted = file.mimetype === 'application/pdf' && /\.pdf$/i.test(file.originalname);
      callback(accepted ? null : new BadRequestException('Solo se admiten documentos PDF'), accepted);
    },
  }))
  async preview(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('Sube el PDF de inscripción');
    try {
      return await this.svc.preview(file.buffer);
    } catch (e: any) {
      if (e instanceof InscriptionPdfError) {
        if (e.code === 'WEB_INTAKE_PDF') {
          return {
            code: e.code,
            action: 'REVIEW_WEB_INTAKE',
            message: e.message,
          };
        }
        throw new BadRequestException({
          statusCode: 400,
          code: e.code,
          message: e.message,
        });
      }
      // Los fallos de base de datos u otros errores internos no son un PDF
      // inválido: dejamos que Nest los trate como error de servidor.
      throw e;
    }
  }

  @Post('commit')
  @Roles('secretaria_admin', 'direccion')
  async commit(@Body() body: { payload: any; academicYearId: string; confirmedDuplicateId?: string | null; mergeIntoStudentId?: string | null }) {
    if (!body?.payload) throw new BadRequestException('Falta el payload de inscripción');
    return this.svc.commit(body.payload, body.academicYearId, body.confirmedDuplicateId, body.mergeIntoStudentId);
  }
}
