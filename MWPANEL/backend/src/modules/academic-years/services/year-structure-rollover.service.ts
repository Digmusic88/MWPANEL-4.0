import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { TutoringGroup } from '../../tutoring/entities/tutoring-group.entity';
import { EvaluationPeriod } from '../../evaluations/entities/evaluation-period.entity';

/** Remapea las ids de grupo de una asignación del año origen a las del destino. Puro y testeable. */
export function resolveClonedAssignmentGroups(
  sourceGroupIds: string[],
  legacyGroupId: string | null,
  map: Map<string, string>,
): { classGroupIds: string[]; legacyClassGroupId: string | null; warning: string | null } {
  const classGroupIds: string[] = [];
  const unmapped: string[] = [];
  for (const gid of sourceGroupIds) {
    const n = map.get(gid);
    if (n) classGroupIds.push(n);
    else unmapped.push(gid);
  }
  const legacyClassGroupId = legacyGroupId ? map.get(legacyGroupId) ?? null : null;
  if (legacyClassGroupId && !classGroupIds.includes(legacyClassGroupId)) {
    classGroupIds.push(legacyClassGroupId);
  }
  const warning =
    unmapped.length > 0
      ? `Asignación con ${unmapped.length} grupo(s) sin mapear (omitidos)`
      : classGroupIds.length === 0
      ? 'Asignación sin grupos mapeables'
      : null;
  return { classGroupIds, legacyClassGroupId, warning };
}

/** Conserva mes, día y hora desplazando una fecha entre cursos consecutivos. */
export function shiftAcademicYearDate(date: Date | string, yearDelta: number): Date {
  const shifted = new Date(date);
  shifted.setFullYear(shifted.getFullYear() + yearDelta);
  return shifted;
}

@Injectable()
export class YearStructureRolloverService {
  private readonly logger = new Logger(YearStructureRolloverService.name);

  constructor(
    @InjectRepository(AcademicYear)
    private readonly yearRepo: Repository<AcademicYear>,
  ) {}

  async getReadiness(yearId: string) {
    const year = await this.yearRepo.findOne({ where: { id: yearId } });
    if (!year) throw new NotFoundException('Año académico no encontrado');
    const manager = this.yearRepo.manager;
    const [classGroups, subjectAssignments, evaluationPeriods, tutoringGroups] = await Promise.all([
      manager.getRepository(ClassGroup).count({ where: { academicYear: { id: yearId } } }),
      manager.getRepository(SubjectAssignment).count({ where: { academicYearId: yearId } }),
      manager.getRepository(EvaluationPeriod).count({ where: { academicYear: { id: yearId } } }),
      manager.getRepository(TutoringGroup).count({ where: { academicYearId: yearId } }),
    ]);
    return {
      ready: classGroups > 0 && subjectAssignments > 0 && evaluationPeriods > 0,
      classGroups,
      subjectAssignments,
      evaluationPeriods,
      tutoringGroups,
    };
  }

  async cloneStructure(sourceYearId: string, targetYearId: string) {
    if (sourceYearId === targetYearId) {
      throw new BadRequestException('El año origen y destino no pueden ser el mismo');
    }
    const [source, target] = await Promise.all([
      this.yearRepo.findOne({ where: { id: sourceYearId } }),
      this.yearRepo.findOne({ where: { id: targetYearId } }),
    ]);
    if (!source) throw new NotFoundException('Año origen no encontrado');
    if (!target) throw new NotFoundException('Año destino no encontrado');
    if (target.isArchived) {
      throw new ConflictException('No se puede clonar sobre un año archivado');
    }

    return this.yearRepo.manager.transaction(async (mgr: EntityManager) => {
      const warnings: string[] = [];
      const groupRepo = mgr.getRepository(ClassGroup);
      const assignRepo = mgr.getRepository(SubjectAssignment);
      const tutRepo = mgr.getRepository(TutoringGroup);
      const periodRepo = mgr.getRepository(EvaluationPeriod);

      const targetGroupCount = await groupRepo
        .createQueryBuilder('g')
        .where('g.academicYearId = :y', { y: targetYearId })
        .getCount();
      if (targetGroupCount > 0) {
        throw new ConflictException('El año destino ya tiene grupos; elige otro año o vacíalo primero');
      }

      // 1) Grupos + mapa old->new
      const sourceGroups = await groupRepo.find({
        where: { academicYear: { id: sourceYearId } },
        relations: ['courses', 'tutor'],
      });
      const groupMap = new Map<string, string>();
      for (const g of sourceGroups) {
        const nuevo = groupRepo.create({
          name: g.name,
          section: g.section,
          courses: g.courses,
          tutor: g.tutor,
          academicYear: { id: targetYearId } as AcademicYear,
        });
        const saved = await groupRepo.save(nuevo);
        groupMap.set(g.id, saved.id);
      }

      // 2) Asignaciones (remapeando grupos)
      const sourceAssignments = await assignRepo.find({
        where: { academicYearId: sourceYearId },
        relations: ['classGroups'],
      });
      let assignCount = 0;
      for (const a of sourceAssignments) {
        const { classGroupIds, legacyClassGroupId, warning } = resolveClonedAssignmentGroups(
          (a.classGroups || []).map((cg) => cg.id),
          a.classGroupId ?? null,
          groupMap,
        );
        if (warning) warnings.push(warning);
        if (classGroupIds.length === 0) continue; // no clonar asignaciones huérfanas
        const nueva = assignRepo.create({
          teacherId: a.teacherId,
          subjectId: a.subjectId,
          academicYearId: targetYearId,
          weeklyHours: a.weeklyHours,
          classGroupId: legacyClassGroupId,
          classGroups: classGroupIds.map((id) => ({ id }) as ClassGroup),
        });
        await assignRepo.save(nueva);
        assignCount++;
      }

      // 3) Tutorías (sin alumnos)
      const sourceTutorings = await tutRepo.find({ where: { academicYearId: sourceYearId } });
      let tutCount = 0;
      for (const t of sourceTutorings) {
        const nueva = tutRepo.create({
          name: t.name,
          tutorId: t.tutorId,
          academicYearId: targetYearId,
          educationalLevelId: t.educationalLevelId ?? null,
          isActive: t.isActive,
        });
        await tutRepo.save(nueva);
        tutCount++;
      }

      // 4) Periodos de evaluación que aún no existan en el destino. Se conserva
      // la estructura del centro (incluidas fechas personalizadas), desplazada
      // por la diferencia de año entre ambos cursos. Nunca se duplican tipos.
      const [sourcePeriods, targetPeriods] = await Promise.all([
        periodRepo.find({
          where: { academicYear: { id: sourceYearId } },
          relations: ['academicYear'],
          order: { startDate: 'ASC' },
        }),
        periodRepo.find({
          where: { academicYear: { id: targetYearId } },
          relations: ['academicYear'],
        }),
      ]);
      const existingPeriodTypes = new Set(targetPeriods.map((period) => period.type));
      const yearDelta =
        new Date(target.startDate).getFullYear() - new Date(source.startDate).getFullYear();
      let periodCount = 0;
      for (const period of sourcePeriods) {
        if (existingPeriodTypes.has(period.type)) continue;
        const clonedPeriod = periodRepo.create({
          name: period.name,
          type: period.type,
          startDate: shiftAcademicYearDate(period.startDate, yearDelta),
          endDate: shiftAcademicYearDate(period.endDate, yearDelta),
          academicYear: { id: targetYearId } as AcademicYear,
          isActive: false,
        });
        await periodRepo.save(clonedPeriod);
        existingPeriodTypes.add(period.type);
        periodCount++;
      }

      if (sourceGroups.length === 0) warnings.push('El año origen no tenía grupos');
      return {
        classGroups: sourceGroups.length,
        subjectAssignments: assignCount,
        tutoringGroups: tutCount,
        evaluationPeriods: periodCount,
        warnings,
      };
    });
  }
}
