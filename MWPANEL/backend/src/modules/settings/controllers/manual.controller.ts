import { Controller, Get, UseGuards, Res, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import * as fs from 'fs';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';

// El PDF se aprovisiona fuera de Git y se monta como volumen de solo lectura
// (host: /opt/mw-panel/backend/manuals). No se sirve por nginx: solo por
// este endpoint autenticado y restringido a ADMIN (RGPD: puede contener
// pantallas del sistema, la descarga queda limitada al personal admin).
const MANUAL_PATH = '/app/manuals/manual-mw-panel-parte1.pdf';

@ApiTags('Manual')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('settings/manual')
export class ManualController {
  // Ruta de 3 segmentos (settings/manual/download) para no colisionar con
  // el @Get(':key') de SettingsController, que captura /settings/manual.
  @Get('download')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Descargar el manual de uso (PDF) — solo administradores' })
  @ApiResponse({ status: 200, description: 'PDF del manual' })
  @ApiResponse({ status: 404, description: 'El manual no está disponible' })
  async download(@Res() res: Response): Promise<void> {
    if (!fs.existsSync(MANUAL_PATH)) {
      throw new NotFoundException('El manual todavía no está disponible');
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Manual-MW-Panel.pdf"',
    );
    fs.createReadStream(MANUAL_PATH).pipe(res);
  }
}
