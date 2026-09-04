import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, BadRequestException, ConflictException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { AcademicYearClosureService } from './services/academic-year-closure.service';
import { YearStructureRolloverService } from './services/year-structure-rollover.service';
import { CurrentAcademicYearService } from './current-academic-year.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('academic-years')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('academic-years')
export class AcademicYearsController {
  constructor(
    @InjectRepository(AcademicYear)
    private readonly academicYearRepository: Repository<AcademicYear>,
    private readonly closureService: AcademicYearClosureService,
    private readonly rolloverService: YearStructureRolloverService,
    private readonly currentAcademicYearService: CurrentAcademicYearService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Obtener todos los años académicos' })
  @ApiResponse({ status: 200, description: 'Lista de años académicos obtenida exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findAll(): Promise<AcademicYear[]> {
    return this.academicYearRepository.find({
      order: { startDate: 'DESC' },
    });
  }

  @Get('current')
  @ApiOperation({ summary: 'Obtener año académico actual' })
  @ApiResponse({ status: 200, description: 'Año académico actual obtenido exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findCurrent(): Promise<AcademicYear | null> {
    return this.academicYearRepository.findOne({
      where: { isCurrent: true, isArchived: false },
    });
  }

  @Get(':id/secretaria-status')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Comprobar el enlace del año académico con Secretaría (solo lectura)' })
  async secretariaStatus(@Param('id') id: string) {
    const year = await this.findOne(id);
    try {
      const rows = await this.academicYearRepository.manager.query(
        `SELECT id, label, start_date, end_date, is_active, is_enrollment_open,
                mwpanel_academic_year_id,
                (label = $2 AND start_date = $3::date AND end_date = $4::date) AS exact_match,
                (mwpanel_academic_year_id = $1) AS linked_to_requested
         FROM secretaria.academic_years
         WHERE mwpanel_academic_year_id = $1
            OR (label = $2 AND start_date = $3::date AND end_date = $4::date)
         ORDER BY CASE WHEN mwpanel_academic_year_id = $1 THEN 0 ELSE 1 END, id`,
        [year.id, year.name, year.startDate, year.endDate],
      );
      const exactRows = rows.filter((row) => row.exact_match);
      const linkedRows = rows.filter((row) => row.linked_to_requested);
      const linked =
        exactRows.length === 1 &&
        linkedRows.length === 1 &&
        exactRows[0].id === linkedRows[0].id;
      const ambiguous = exactRows.length > 1 || linkedRows.length > 1;
      const conflict =
        !ambiguous &&
        ((linkedRows.length > 0 && !linked) ||
          exactRows.some(
            (row) => row.mwpanel_academic_year_id && row.mwpanel_academic_year_id !== year.id,
          ));
      const rawSecretariaYear = linkedRows[0] || exactRows[0] || null;
      const secretariaYear = rawSecretariaYear
        ? Object.fromEntries(
            Object.entries(rawSecretariaYear).filter(
              ([key]) => key !== 'exact_match' && key !== 'linked_to_requested',
            ),
          )
        : null;
      return {
        available: true,
        linked,
        matchedByName:
          exactRows.length === 1 &&
          linkedRows.length === 0 &&
          !exactRows[0].mwpanel_academic_year_id,
        ambiguous,
        conflict,
        secretariaYear,
      };
    } catch {
      return {
        available: false,
        linked: false,
        matchedByName: false,
        ambiguous: false,
        conflict: false,
        secretariaYear: null,
      };
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener año académico por ID' })
  @ApiResponse({ status: 200, description: 'Año académico obtenido exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findOne(@Param('id') id: string): Promise<AcademicYear> {
    const academicYear = await this.academicYearRepository.findOne({
      where: { id },
    });
    
    if (!academicYear) {
      throw new BadRequestException('Año académico no encontrado');
    }
    
    return academicYear;
  }

  @Post()
  @ApiOperation({ summary: 'Crear año académico' })
  @ApiResponse({ status: 201, description: 'Año académico creado exitosamente' })
  @Roles(UserRole.ADMIN)
  async create(@Body() createData: {
    name: string;
    startDate: string;
    endDate: string;
    isActive?: boolean;
  }): Promise<AcademicYear> {
    // Validate dates
    const startDate = new Date(createData.startDate);
    const endDate = new Date(createData.endDate);
    
    if (startDate >= endDate) {
      throw new BadRequestException('La fecha de inicio debe ser anterior a la fecha de fin');
    }

    // Check for overlapping academic years
    const overlapping = await this.academicYearRepository
      .createQueryBuilder('ay')
      .where('ay.startDate <= :endDate AND ay.endDate >= :startDate', {
        startDate,
        endDate,
      })
      .getOne();

    if (overlapping) {
      throw new BadRequestException('Ya existe un año académico que se superpone con estas fechas');
    }

    const academicYear = this.academicYearRepository.create({
      name: createData.name,
      startDate,
      endDate,
      isCurrent: createData.isActive ?? false,
    });

    return this.academicYearRepository.save(academicYear);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Actualizar año académico' })
  @ApiResponse({ status: 200, description: 'Año académico actualizado exitosamente' })
  @Roles(UserRole.ADMIN)
  async update(@Param('id') id: string, @Body() updateData: {
    name?: string;
    startDate?: string;
    endDate?: string;
    isActive?: boolean;
  }): Promise<AcademicYear> {
    const academicYear = await this.findOne(id);

    if (updateData.startDate || updateData.endDate) {
      const startDate = updateData.startDate ? new Date(updateData.startDate) : academicYear.startDate;
      const endDate = updateData.endDate ? new Date(updateData.endDate) : academicYear.endDate;
      
      if (startDate >= endDate) {
        throw new BadRequestException('La fecha de inicio debe ser anterior a la fecha de fin');
      }

      // Check for overlapping academic years (excluding current one)
      const overlapping = await this.academicYearRepository
        .createQueryBuilder('ay')
        .where('ay.id != :id AND ay.startDate <= :endDate AND ay.endDate >= :startDate', {
          id,
          startDate,
          endDate,
        })
        .getOne();

      if (overlapping) {
        throw new BadRequestException('Ya existe un año académico que se superpone con estas fechas');
      }
    }

    // Map isActive to isCurrent
    const mappedUpdateData = { ...updateData };
    if (updateData.isActive !== undefined) {
      mappedUpdateData['isCurrent'] = updateData.isActive;
      delete mappedUpdateData.isActive;
    }

    Object.assign(academicYear, mappedUpdateData);
    
    if (updateData.startDate) {
      academicYear.startDate = new Date(updateData.startDate);
    }
    if (updateData.endDate) {
      academicYear.endDate = new Date(updateData.endDate);
    }

    return this.academicYearRepository.save(academicYear);
  }

  @Put(':id/activate')
  @ApiOperation({ summary: 'Activar año académico' })
  @ApiResponse({ status: 200, description: 'Año académico activado exitosamente' })
  @Roles(UserRole.ADMIN)
  async activate(@Param('id') id: string): Promise<AcademicYear> {
    await this.findOne(id); // 404/BadRequest si no existe
    const current = await this.academicYearRepository.findOne({ where: { isCurrent: true } });
    if (current && current.id !== id) {
      const readiness = await this.rolloverService.getReadiness(id);
      if (!readiness.ready) {
        throw new ConflictException(
          `El año destino no está preparado: ${readiness.classGroups} grupos, ` +
          `${readiness.subjectAssignments} asignaciones y ${readiness.evaluationPeriods} periodos`,
        );
      }
    }
    const result = await this.academicYearRepository.manager.transaction(async (mgr) => {
      // EntityManager.update no admite un criterio vacío. QueryBuilder expresa
      // de forma válida el UPDATE global y mantiene el desmarcado dentro de la
      // misma transacción que activa el curso elegido.
      await mgr
        .createQueryBuilder()
        .update(AcademicYear)
        .set({ isCurrent: false })
        .where('"isCurrent" = :isCurrent', { isCurrent: true })
        .execute();
      await mgr.update(AcademicYear, { id }, { isCurrent: true, isArchived: false, archivedAt: null });
      return mgr.findOne(AcademicYear, { where: { id } });
    });
    this.currentAcademicYearService.invalidate();
    return result;
  }

  @Put(':id/archive')
  @ApiOperation({ summary: 'Archivar año académico' })
  @Roles(UserRole.ADMIN)
  async archive(@Param('id') id: string): Promise<AcademicYear> {
    const year = await this.findOne(id);
    if (year.isCurrent) {
      throw new ConflictException('No se puede archivar el año académico activo; activa otro año antes de archivarlo');
    }
    if (year.isArchived) return year; // idempotente
    year.isArchived = true;
    year.archivedAt = new Date();
    const saved = await this.academicYearRepository.save(year);
    this.currentAcademicYearService.invalidate();
    return saved;
  }

  @Put(':id/close')
  @ApiOperation({ summary: 'Cerrar el año: reconstruye el expediente y lo archiva (solo lectura)' })
  @Roles(UserRole.ADMIN)
  async close(@Param('id') id: string, @CurrentUser() user: any, @Body('reason') reason?: string) {
    const year = await this.findOne(id);
    return this.closureService.closeYear(
      id,
      user.id,
      reason || `Cierre ordinario del curso académico ${year.name}`,
    );
  }

  @Put(':id/unarchive')
  @ApiOperation({ summary: 'Desarchivar año académico' })
  @Roles(UserRole.ADMIN)
  async unarchive(@Param('id') id: string): Promise<AcademicYear> {
    const year = await this.findOne(id);
    if (year.closedAt) throw new ConflictException('Un curso cerrado de forma definitiva no se puede reabrir; los cursos solo archivados sí pueden desarchivarse');
    year.isArchived = false;
    year.archivedAt = null;
    const saved = await this.academicYearRepository.save(year);
    this.currentAcademicYearService.invalidate();
    return saved;
  }

  @Post(':id/clone-structure')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Clonar la estructura (grupos/asignaciones/tutorías) de otro año a este, sin alumnos' })
  async cloneStructure(
    @Param('id') id: string,
    @Query('sourceYearId') sourceYearId: string,
  ) {
    if (!sourceYearId) {
      throw new BadRequestException('Falta sourceYearId');
    }
    return this.rolloverService.cloneStructure(sourceYearId, id);
  }

  @Get(':id/readiness')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Comprobar si un año tiene estructura suficiente para activarse' })
  async getReadiness(@Param('id') id: string) {
    return this.rolloverService.getReadiness(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar año académico' })
  @ApiResponse({ status: 200, description: 'Año académico eliminado exitosamente' })
  @Roles(UserRole.ADMIN)
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    const academicYear = await this.findOne(id);
    try {
      await this.academicYearRepository.remove(academicYear);
    } catch (e: any) {
      if (e?.code === '23503') {
        throw new ConflictException('No se puede eliminar: el año académico tiene datos asociados (grupos, asignaciones, periodos, matrículas…). Archívalo en su lugar.');
      }
      throw e;
    }
    return { message: 'Año académico eliminado exitosamente' };
  }
}
