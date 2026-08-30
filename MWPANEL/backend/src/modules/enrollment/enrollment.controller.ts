import { 
  Controller, 
  Post, 
  Body, 
  UseGuards,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  Get,
  Res
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiResponse, ApiConsumes } from '@nestjs/swagger';
import { Response } from 'express';
import { EnrollmentService } from './enrollment.service';
import { BulkImportService } from './services/bulk-import.service';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Inscripción')
@Controller('enrollment')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EnrollmentController {
  constructor(
    private readonly enrollmentService: EnrollmentService,
    private readonly bulkImportService: BulkImportService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Procesar inscripción de estudiante y familia' })
  @ApiResponse({ status: 201, description: 'Inscripción completada exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 409, description: 'Email ya existe' })
  async createEnrollment(@Body() createEnrollmentDto: CreateEnrollmentDto) {
    return this.enrollmentService.processEnrollment(createEnrollmentDto);
  }

  @Post('bulk-import')
  @Roles(UserRole.ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Importación masiva de estudiantes y familias desde archivo Excel/CSV' })
  @ApiResponse({ status: 200, description: 'Archivo procesado exitosamente' })
  @ApiResponse({ status: 400, description: 'Error en el archivo o datos inválidos' })
  async bulkImport(@UploadedFile() file: any) {
    if (!file) {
      throw new Error('No se proporcionó ningún archivo');
    }

    return this.bulkImportService.processBulkImport(file);
  }

  @Get('template')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Descargar plantilla Excel para importación masiva' })
  @ApiResponse({ status: 200, description: 'Plantilla Excel generada exitosamente' })
  async downloadTemplate(@Res() res: Response) {
    const template = await this.bulkImportService.generateTemplate();
      
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="plantilla_inscripcion_masiva.xlsx"',
        'Content-Length': template.length.toString(),
      });

    res.send(template);
  }

  @Post('bulk-import-simplified')
  @Roles(UserRole.ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Importación masiva simplificada - Solo datos básicos necesarios' })
  @ApiResponse({ status: 200, description: 'Archivo procesado exitosamente' })
  @ApiResponse({ status: 400, description: 'Error en el archivo o datos inválidos' })
  async bulkImportSimplified(@UploadedFile() file: any) {
    if (!file) {
      throw new Error('No se proporcionó ningún archivo');
    }

    return this.bulkImportService.processSimplifiedBulkImport(file);
  }

  @Get('template-simplified')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Descargar plantilla Excel simplificada para importación con datos reducidos' })
  @ApiResponse({ status: 200, description: 'Plantilla Excel simplificada generada exitosamente' })
  async downloadSimplifiedTemplate(@Res() res: Response) {
    const template = await this.bulkImportService.generateSimplifiedTemplate();
      
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="plantilla_inscripcion_simplificada.xlsx"',
        'Content-Length': template.length.toString(),
      });

    res.send(template);
  }
}
