import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { AcademicRecordsService } from '../../academic-records/academic-records.service';
import { CurrentAcademicYearService } from '../current-academic-year.service';

@Injectable()
export class AcademicYearClosureService {
  constructor(
    @InjectRepository(AcademicYear)
    private readonly yearRepo: Repository<AcademicYear>,
    private readonly academicRecordsService: AcademicRecordsService,
    private readonly current: CurrentAcademicYearService,
  ) {}

  async closeYear(id: string, actorUserId: string, reason: string) {
    const year = await this.yearRepo.findOne({ where: { id } });
    if (!year) throw new NotFoundException('Año académico no encontrado');
    if (year.isCurrent) {
      throw new ConflictException(
        'No se puede cerrar el año activo. Activa otro año primero.',
      );
    }

    if (year.isArchived) {
      return { archived: true, expediente: { students: 0, records: 0 } };
    }

    if (!actorUserId) throw new ConflictException('No se ha podido identificar al responsable del cierre');
    const closureReason = reason?.trim();
    if (!closureReason || closureReason.length < 10) {
      throw new ConflictException('El cierre requiere un motivo de al menos 10 caracteres');
    }

    // El expediente es condición de cierre: nunca archivar un curso si su
    // reconstrucción ha fallado o ha quedado incompleta por una excepción.
    const expediente = await this.academicRecordsService.buildYear(id);

    if (expediente.records !== expediente.students) {
      throw new ConflictException(
        `No se puede cerrar el curso: el expediente está incompleto (${expediente.records} de ${expediente.students} alumnos reconstruidos).`,
      );
    }

    const closedAt = new Date();
    await this.yearRepo.manager.transaction(async (manager) => {
      await manager.query(
        `UPDATE academic_records
         SET status = 'completed', "endDate" = COALESCE("endDate", $2::date),
             "isActive" = false, "updatedAt" = now()
         WHERE "academicYearId" = $1 AND status = 'active'`,
        [year.id, year.endDate],
      );
      await manager.update(AcademicYear, { id: year.id }, {
        isArchived: true,
        archivedAt: closedAt,
        closedAt,
        closedByUserId: actorUserId,
        closureReason,
      });
    });

    year.isArchived = true;
    year.archivedAt = closedAt;
    year.closedAt = closedAt;
    year.closedByUserId = actorUserId;
    year.closureReason = closureReason;

    this.current.invalidate();
    return { archived: true, expediente };
  }
}
