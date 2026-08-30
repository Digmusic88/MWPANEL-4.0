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

  async closeYear(id: string) {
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

    // El expediente es condición de cierre: nunca archivar un curso si su
    // reconstrucción ha fallado o ha quedado incompleta por una excepción.
    const expediente = await this.academicRecordsService.buildYear(id);

    // Marcar archivado (idempotente)
    year.isArchived = true;
    year.archivedAt = new Date();
    await this.yearRepo.save(year);

    this.current.invalidate();
    return { archived: true, expediente };
  }
}
