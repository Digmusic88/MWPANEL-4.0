import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { TutoringGroup } from '../../tutoring/entities/tutoring-group.entity';
import { EvaluationPeriod } from '../../evaluations/entities/evaluation-period.entity';
import { TeachingAssignmentAuthorization } from '../../academic-organization/entities/teaching-assignment.entity';
import { SubjectGroupTeacher } from '../../academic-organization/entities/subject-group-teacher.entity';
import {
  GroupTeacherRole,
  TeachingAssignmentStatus,
} from '../../academic-organization/academic-organization.types';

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
  shifted.setUTCFullYear(shifted.getUTCFullYear() + yearDelta);
  return shifted;
}

function dateOnly(date: Date | string): string {
  return new Date(date).toISOString().slice(0, 10);
}

function shiftedDateWithinYear(
  date: Date | string | null | undefined,
  yearDelta: number,
  minimum: string,
  maximum: string,
  fallback: string,
): string {
  if (!date) return fallback;
  const shifted = dateOnly(shiftAcademicYearDate(date, yearDelta));
  if (shifted < minimum) return minimum;
  if (shifted > maximum) return maximum;
  return shifted;
}

export interface RolloverIntegrity {
  unlinkedAssignments: number;
  unsafeGroups: number;
  unsafeAuthorizations: number;
  classStudents: number;
  subjectStudents: number;
  memberships: number;
  scheduleSessions: number;
}

export function isCleanRolloverIntegrity(integrity: RolloverIntegrity): boolean {
  return Object.values(integrity).every((value) => Number(value || 0) === 0);
}

@Injectable()
export class YearStructureRolloverService {
  constructor(
    @InjectRepository(AcademicYear)
    private readonly yearRepo: Repository<AcademicYear>,
  ) {}

  async getReadiness(yearId: string) {
    const year = await this.yearRepo.findOne({ where: { id: yearId } });
    if (!year) throw new NotFoundException('Año académico no encontrado');
    const manager = this.yearRepo.manager;
    const [classGroups, subjectAssignments, evaluationPeriods, tutoringGroups, organizationRows] = await Promise.all([
      manager.getRepository(ClassGroup).count({ where: { academicYear: { id: yearId } } }),
      manager.getRepository(SubjectAssignment).count({ where: { academicYearId: yearId } }),
      manager.getRepository(EvaluationPeriod).count({ where: { academicYear: { id: yearId } } }),
      manager.getRepository(TutoringGroup).count({ where: { academicYearId: yearId } }),
      manager.query(
        `SELECT
           (SELECT count(*)::int FROM teaching_assignments
             WHERE "academicYearId" = $1) AS "teachingAssignments",
           (SELECT count(*)::int FROM subject_assignments
             WHERE "academicYearId" = $1 AND "teachingAssignmentId" IS NOT NULL) AS "linkedSubjectAssignments",
           (SELECT count(*)::int FROM subject_assignments
             WHERE "academicYearId" = $1 AND "teachingAssignmentId" IS NULL) AS "unlinkedSubjectAssignments",
           (SELECT count(*)::int FROM subject_assignments
             WHERE "academicYearId" = $1 AND "organizationStatus" = 'draft') AS "draftSubjectAssignments",
           (SELECT count(*)::int FROM teaching_assignments
             WHERE "academicYearId" = $1 AND status = 'draft'
               AND "canCreateGroups" = false
               AND "canManageMemberships" = false
               AND "canManageSchedule" = false) AS "safeDraftTeachingAssignments"`,
        [yearId],
      ),
    ]);
    const organization = organizationRows[0] || {};
    const teachingAssignments = Number(organization.teachingAssignments || 0);
    const linkedSubjectAssignments = Number(organization.linkedSubjectAssignments || 0);
    const unlinkedSubjectAssignments = Number(organization.unlinkedSubjectAssignments || 0);
    const draftSubjectAssignments = Number(organization.draftSubjectAssignments || 0);
    const safeDraftTeachingAssignments = Number(organization.safeDraftTeachingAssignments || 0);
    return {
      ready:
        classGroups > 0 &&
        subjectAssignments > 0 &&
        evaluationPeriods > 0 &&
        unlinkedSubjectAssignments === 0,
      classGroups,
      subjectAssignments,
      evaluationPeriods,
      tutoringGroups,
      teachingAssignments,
      linkedSubjectAssignments,
      unlinkedSubjectAssignments,
      safeDraft:
        subjectAssignments > 0 &&
        linkedSubjectAssignments === subjectAssignments &&
        draftSubjectAssignments === subjectAssignments &&
        teachingAssignments > 0 &&
        safeDraftTeachingAssignments === teachingAssignments,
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
    if (new Date(target.startDate) <= new Date(source.endDate)) {
      throw new BadRequestException('El año destino debe comenzar después de que termine el año origen');
    }

    return this.yearRepo.manager.transaction(async (mgr: EntityManager) => {
      const warnings: string[] = [];
      const groupRepo = mgr.getRepository(ClassGroup);
      const assignRepo = mgr.getRepository(SubjectAssignment);
      const periodRepo = mgr.getRepository(EvaluationPeriod);
      const teachingRepo = mgr.getRepository(TeachingAssignmentAuthorization);
      const groupTeacherRepo = mgr.getRepository(SubjectGroupTeacher);

      // Evita dos clonaciones concurrentes sobre el mismo destino. El lock vive
      // únicamente durante esta transacción y no depende de datos de producción.
      await mgr.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `academic-year-rollover:${targetYearId}`,
      ]);

      const [targetGroupCount, targetAssignmentCount, targetTeachingCount] = await Promise.all([
        groupRepo
          .createQueryBuilder('g')
          .where('g.academicYearId = :y', { y: targetYearId })
          .getCount(),
        assignRepo.count({ where: { academicYearId: targetYearId } }),
        teachingRepo.count({ where: { academicYearId: targetYearId } }),
      ]);
      if (targetGroupCount > 0 || targetAssignmentCount > 0 || targetTeachingCount > 0) {
        throw new ConflictException(
          'El año destino ya tiene estructura académica; elige otro año o vacíalo primero',
        );
      }

      const targetStart = dateOnly(target.startDate);
      const targetEnd = dateOnly(target.endDate);
      const yearDelta =
        new Date(target.startDate).getUTCFullYear() - new Date(source.startDate).getUTCFullYear();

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

      // 2) Asignaciones docentes + grupos de materia. Las autorizaciones se
      // reconstruyen siempre como borrador y sin capacidades hasta validación.
      const sourceAssignments = await assignRepo.find({
        where: { academicYearId: sourceYearId },
        relations: ['classGroups'],
      });
      const sourceAuthorizations = await teachingRepo.find({
        where: { academicYearId: sourceYearId },
      });
      const sourceAuthorizationById = new Map(
        sourceAuthorizations.map((authorization) => [authorization.id, authorization]),
      );
      const sourceAuthorizationIds = sourceAuthorizations.map((authorization) => authorization.id);
      const [authorizationGroupRows, authorizationTimeSlotRows, authorizationClassroomRows] =
        sourceAuthorizationIds.length > 0
          ? await Promise.all([
              mgr.query(
                `SELECT "teachingAssignmentId", "classGroupId"
                   FROM teaching_assignment_class_groups
                  WHERE "teachingAssignmentId" = ANY($1::uuid[])`,
                [sourceAuthorizationIds],
              ),
              mgr.query(
                `SELECT "teachingAssignmentId", "timeSlotId"
                   FROM teaching_assignment_time_slots
                  WHERE "teachingAssignmentId" = ANY($1::uuid[])`,
                [sourceAuthorizationIds],
              ),
              mgr.query(
                `SELECT "teachingAssignmentId", "classroomId"
                   FROM teaching_assignment_classrooms
                  WHERE "teachingAssignmentId" = ANY($1::uuid[])`,
                [sourceAuthorizationIds],
              ),
            ])
          : [[], [], []];
      const sourceAssignmentIds = sourceAssignments.map((assignment) => assignment.id);
      const sourceGroupTeachers = sourceAssignmentIds.length
        ? await groupTeacherRepo.find({
            where: {
              subjectAssignmentId: In(sourceAssignmentIds),
              status: 'active',
            },
          })
        : [];
      const teachersByAssignment = new Map<string, SubjectGroupTeacher[]>();
      for (const teacher of sourceGroupTeachers) {
        const rows = teachersByAssignment.get(teacher.subjectAssignmentId) || [];
        rows.push(teacher);
        teachersByAssignment.set(teacher.subjectAssignmentId, rows);
      }

      const clonedAuthorizationBySourceId = new Map<string, TeachingAssignmentAuthorization>();
      const syntheticAuthorizationByScope = new Map<string, TeachingAssignmentAuthorization>();

      const insertAuthorizationLinks = async (
        table: 'teaching_assignment_class_groups' | 'teaching_assignment_time_slots' | 'teaching_assignment_classrooms',
        column: 'classGroupId' | 'timeSlotId' | 'classroomId',
        authorizationId: string,
        ids: string[],
      ) => {
        const uniqueIds = [...new Set(ids)].sort();
        if (uniqueIds.length === 0) return;
        await mgr.query(
          `INSERT INTO ${table} ("teachingAssignmentId", "${column}")
           SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
          [authorizationId, uniqueIds],
        );
      };

      const cloneSourceAuthorization = async (sourceAuthorizationId: string) => {
        const cached = clonedAuthorizationBySourceId.get(sourceAuthorizationId);
        if (cached) return cached;
        const original = sourceAuthorizationById.get(sourceAuthorizationId);
        if (!original) return null;
        const mappedPrimaryGroupId = original.classGroupId
          ? groupMap.get(original.classGroupId) ?? null
          : null;
        let validFrom = shiftedDateWithinYear(
          original.validFrom,
          yearDelta,
          targetStart,
          targetEnd,
          targetStart,
        );
        let validTo = shiftedDateWithinYear(
          original.validTo,
          yearDelta,
          targetStart,
          targetEnd,
          targetEnd,
        );
        if (validTo < validFrom) {
          warnings.push(
            `La autorización ${sourceAuthorizationId} tenía una vigencia incompatible; se ajustó al curso destino completo`,
          );
          validFrom = targetStart;
          validTo = targetEnd;
        }
        const cloned = await teachingRepo.save(
          teachingRepo.create({
            academicYearId: targetYearId,
            subjectId: original.subjectId,
            teacherId: original.teacherId,
            classGroupId: mappedPrimaryGroupId,
            validFrom,
            validTo,
            status: TeachingAssignmentStatus.DRAFT,
            canCreateGroups: false,
            canManageMemberships: false,
            canManageSchedule: false,
            version: 1,
            createdByUserId: null,
          }),
        );
        clonedAuthorizationBySourceId.set(sourceAuthorizationId, cloned);
        const mappedAllowedGroups = authorizationGroupRows
          .filter((row) => row.teachingAssignmentId === sourceAuthorizationId)
          .map((row) => groupMap.get(row.classGroupId))
          .filter((id): id is string => Boolean(id));
        if (mappedPrimaryGroupId) mappedAllowedGroups.push(mappedPrimaryGroupId);
        await insertAuthorizationLinks(
          'teaching_assignment_class_groups',
          'classGroupId',
          cloned.id,
          mappedAllowedGroups,
        );
        await insertAuthorizationLinks(
          'teaching_assignment_time_slots',
          'timeSlotId',
          cloned.id,
          authorizationTimeSlotRows
            .filter((row) => row.teachingAssignmentId === sourceAuthorizationId)
            .map((row) => row.timeSlotId),
        );
        await insertAuthorizationLinks(
          'teaching_assignment_classrooms',
          'classroomId',
          cloned.id,
          authorizationClassroomRows
            .filter((row) => row.teachingAssignmentId === sourceAuthorizationId)
            .map((row) => row.classroomId),
        );
        return cloned;
      };

      const createSyntheticAuthorization = async (
        assignment: SubjectAssignment,
        classGroupIds: string[],
        legacyClassGroupId: string | null,
      ) => {
        // Varias agrupaciones legacy equivalentes comparten una autorización.
        // La clave coincide con el ámbito protegido por el índice único de BD.
        const scopeKey = [
          assignment.teacherId,
          assignment.subjectId,
          legacyClassGroupId || 'none',
        ].join(':');
        const cached = syntheticAuthorizationByScope.get(scopeKey);
        if (cached) {
          await insertAuthorizationLinks(
            'teaching_assignment_class_groups',
            'classGroupId',
            cached.id,
            classGroupIds,
          );
          return cached;
        }
        const cloned = await teachingRepo.save(
          teachingRepo.create({
            academicYearId: targetYearId,
            subjectId: assignment.subjectId,
            teacherId: assignment.teacherId,
            classGroupId: legacyClassGroupId,
            validFrom: targetStart,
            validTo: targetEnd,
            status: TeachingAssignmentStatus.DRAFT,
            canCreateGroups: false,
            canManageMemberships: false,
            canManageSchedule: false,
            version: 1,
            createdByUserId: null,
          }),
        );
        syntheticAuthorizationByScope.set(scopeKey, cloned);
        await insertAuthorizationLinks(
          'teaching_assignment_class_groups',
          'classGroupId',
          cloned.id,
          classGroupIds,
        );
        return cloned;
      };

      let assignCount = 0;
      for (const a of sourceAssignments) {
        const { classGroupIds, legacyClassGroupId, warning } = resolveClonedAssignmentGroups(
          (a.classGroups || []).map((cg) => cg.id),
          a.classGroupId ?? null,
          groupMap,
        );
        if (warning) warnings.push(warning);
        if (classGroupIds.length === 0) continue; // no clonar asignaciones huérfanas
        let authorization = a.teachingAssignmentId
          ? await cloneSourceAuthorization(a.teachingAssignmentId)
          : null;
        if (!authorization) {
          if (a.teachingAssignmentId) {
            warnings.push(
              `La asignación ${a.id} tenía una autorización inexistente; se reconstruyó como borrador`,
            );
          }
          authorization = await createSyntheticAuthorization(a, classGroupIds, legacyClassGroupId);
        }
        // El ámbito clonado debe contener, como mínimo, todos los grupos base
        // de la agrupación que queda enlazada a esta autorización.
        await insertAuthorizationLinks(
          'teaching_assignment_class_groups',
          'classGroupId',
          authorization.id,
          classGroupIds,
        );
        const nueva = assignRepo.create({
          teacherId: a.teacherId,
          subjectId: a.subjectId,
          academicYearId: targetYearId,
          name: a.name,
          weeklyHours: a.weeklyHours,
          notes: a.notes,
          classGroupId: legacyClassGroupId,
          classGroups: classGroupIds.map((id) => ({ id }) as ClassGroup),
          teachingAssignmentId: authorization.id,
          organizationStatus: 'draft',
          validFrom: authorization.validFrom,
          validTo: authorization.validTo,
          organizationVersion: 1,
          archivedAt: null,
        });
        const savedAssignment = await assignRepo.save(nueva);
        const teachers = teachersByAssignment.get(a.id) || [];
        const structuralTeachers = teachers.length
          ? teachers
          : [
              {
                teacherId: a.teacherId,
                role: GroupTeacherRole.PRIMARY,
              } as SubjectGroupTeacher,
            ];
        for (const teacher of structuralTeachers) {
          await groupTeacherRepo.save(
            groupTeacherRepo.create({
              subjectAssignmentId: savedAssignment.id,
              teacherId: teacher.teacherId,
              role: teacher.role,
              effectiveFrom: authorization.validFrom,
              effectiveTo: null,
              status: 'active',
              createdByUserId: null,
            }),
          );
        }
        assignCount++;
      }

      // La tutoría ya forma parte del grupo de clase (`class_groups.tutorId`).
      // Los antiguos tutoring_groups se conservan para consulta histórica,
      // pero nunca se clonan a cursos nuevos para evitar dos fuentes de verdad.
      const legacyTutoringCount = await mgr.getRepository(TutoringGroup).count({
        where: { academicYearId: sourceYearId },
      });
      if (legacyTutoringCount > 0) {
        warnings.push(
          `${legacyTutoringCount} tutoría(s) históricas no se duplicaron: el tutor ya viaja con cada grupo de clase`,
        );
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

      // Postcondición: si cualquier camino legacy hubiera introducido alumnos,
      // sesiones o una autorización utilizable, se revierte toda la clonación.
      const integrityRows = await mgr.query(
        `SELECT
           (SELECT count(*)::int FROM subject_assignments
             WHERE "academicYearId" = $1 AND "teachingAssignmentId" IS NULL) AS "unlinkedAssignments",
           (SELECT count(*)::int FROM subject_assignments
             WHERE "academicYearId" = $1 AND "organizationStatus" <> 'draft') AS "unsafeGroups",
           (SELECT count(*)::int FROM teaching_assignments
             WHERE "academicYearId" = $1
               AND (status <> 'draft' OR "canCreateGroups" OR "canManageMemberships" OR "canManageSchedule")) AS "unsafeAuthorizations",
           (SELECT count(*)::int FROM class_students cs
             JOIN class_groups cg ON cg.id = cs."classId"
            WHERE cg."academicYearId" = $1) AS "classStudents",
           (SELECT count(*)::int FROM subject_assignment_students sas
             JOIN subject_assignments sa ON sa.id = sas."subjectAssignmentId"
            WHERE sa."academicYearId" = $1) AS "subjectStudents",
           (SELECT count(*)::int FROM subject_group_memberships
             WHERE "academicYearId" = $1) AS memberships,
           (SELECT count(*)::int FROM schedule_sessions
             WHERE "academicYearId" = $1) AS "scheduleSessions"`,
        [targetYearId],
      );
      const integrity = integrityRows[0] as RolloverIntegrity;
      if (!isCleanRolloverIntegrity(integrity)) {
        throw new ConflictException(
          'La estructura destino no cumple la condición de borrador limpio; no se ha guardado ningún cambio',
        );
      }

      if (sourceGroups.length === 0) warnings.push('El año origen no tenía grupos');
      return {
        classGroups: sourceGroups.length,
        subjectAssignments: assignCount,
        teachingAssignments:
          clonedAuthorizationBySourceId.size + syntheticAuthorizationByScope.size,
        tutoringGroups: 0,
        evaluationPeriods: periodCount,
        students: 0,
        memberships: 0,
        scheduleSessions: 0,
        status: 'draft',
        capabilitiesEnabled: false,
        warnings,
      };
    });
  }
}
