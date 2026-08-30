import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { Subject } from '../students/entities/subject.entity';
import { Cycle } from '../students/entities/cycle.entity';
import { EducationalLevel, EducationalLevelCode } from '../students/entities/educational-level.entity';
import { PRIMARIA_AREAS } from '../../database/seeds/primaria-curriculum.data';
import { INFANTIL_AREAS } from '../../database/seeds/infantil-curriculum.data';

const CYCLE_KEY_TO_ORDER: Record<string, number> = { PRIMER: 1, SEGUNDO: 2, TERCER: 3 };

interface MismatchRow {
  id: string;
  code: string;
  cycleId: string;
  currentSubjectId: string;
  areaName: string;
}

interface SaberSeed {
  code: string;
  description: string;
  cycleId: string;
  /**
   * `block`/`title` son opcionales aquí porque los tests unitarios (mock de repos, sin BD real)
   * invocan este método sin ellos. En producción (reseedCycles) SIEMPRE se pasan: la columna
   * `basic_knowledge.block` y `basic_knowledge.title` son NOT NULL sin default (ver entidad),
   * así que un insert real sin ellas rompería con violación de constraint.
   */
  block?: string;
  title?: string;
}

@Injectable()
export class SaberesCycleReseedService {
  private readonly logger = new Logger(SaberesCycleReseedService.name);

  constructor(
    @InjectRepository(BasicKnowledge) private readonly bkRepo: Repository<BasicKnowledge>,
    @InjectRepository(Subject) private readonly subjectRepo: Repository<Subject>,
    @InjectRepository(Cycle) private readonly cycleRepo: Repository<Cycle>,
    @InjectRepository(EducationalLevel) private readonly levelRepo: Repository<EducationalLevel>,
  ) {}

  private async countSubjectsWithSaberes(): Promise<number> {
    const r = await this.bkRepo
      .createQueryBuilder('bk')
      .select('COUNT(DISTINCT bk.subjectId)', 'n')
      .getRawOne();
    return Number(r.n);
  }

  /**
   * Filas cuyo cycleId ≠ el ciclo del course de su subject. Devuelve con areaName (=subject.name).
   *
   * Solo aplica a Infantil/Primaria: Secundaria (ESO) ancla sus saberes por `courseId` directo
   * (no por `cycleId` — confirmado en BD: el 100% de las filas de ESO tienen cycleId NULL /
   * courseId NOT NULL), así que el filtro `bk.cycleId IS NOT NULL` las excluye automáticamente.
   */
  async getSubjectCycleMismatchRows(): Promise<MismatchRow[]> {
    const rows = await this.bkRepo
      .createQueryBuilder('bk')
      .innerJoin('bk.subject', 's')
      .innerJoin('courses', 'c', 'c.id = s.courseId')
      .where('bk.cycleId IS NOT NULL')
      .andWhere('c.cycleId <> bk.cycleId')
      .select(['bk.id AS id', 'bk.code AS code', 'bk.cycleId AS "cycleId"', 's.id AS "currentSubjectId"', 's.name AS "areaName"'])
      .getRawMany();
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      cycleId: r.cycleId,
      currentSubjectId: r.currentSubjectId,
      areaName: r.areaName,
    }));
  }

  /** Subject-de-curso correcto para (área, ciclo): mismo name, course.cycleId=cycleId, menor course.order. */
  async resolveCorrectSubjectForCycle(areaName: string, cycleId: string): Promise<{ id: string } | null> {
    const r = await this.subjectRepo
      .createQueryBuilder('s')
      .innerJoin('courses', 'c', 'c.id = s.courseId')
      .where('s.name = :areaName', { areaName })
      .andWhere('c.cycleId = :cycleId', { cycleId })
      .orderBy('c.order', 'ASC')
      .select('s.id', 'id')
      .limit(1)
      .getRawOne();
    return r ? { id: r.id } : null;
  }

  async reanchorMisplaced(): Promise<number> {
    const rows = await this.getSubjectCycleMismatchRows();
    let n = 0;
    for (const row of rows) {
      const correct = await this.resolveCorrectSubjectForCycle(row.areaName, row.cycleId);
      if (!correct) {
        this.logger.warn(`Sin subject correcto para re-anclar bk=${row.id} area=${row.areaName} cycle=${row.cycleId}`);
        continue;
      }
      if (correct.id === row.currentSubjectId) continue;
      await this.bkRepo.update(row.id, { subjectId: correct.id });
      n++;
    }
    return n;
  }

  /** Upsert de un saber en cada curso; devuelve cuántas filas nuevas creó (idempotente por (subjectId,code,cycleId)). */
  async upsertSaberForCourses(saber: SaberSeed, courses: { id: string }[]): Promise<number> {
    let created = 0;
    for (const c of courses) {
      const existing = await this.bkRepo.findOne({
        where: { subjectId: c.id, code: saber.code, cycleId: saber.cycleId },
      });
      if (existing) continue;
      // Nota: se pasa un objeto plano a `save()` (sin `bkRepo.create()`) porque el mock de
      // repositorio de los tests unitarios no implementa `.create` (solo find/findOne/save/update).
      // `save()` con un objeto plano es equivalente en TypeORM y evita ese acoplamiento al test.
      await this.bkRepo.save({
        subjectId: c.id,
        code: saber.code,
        block: saber.block ?? saber.code.charAt(0),
        title: saber.title ?? saber.code,
        description: saber.description,
        cycleId: saber.cycleId,
        knowledgeType: 'KNOWLEDGE',
      });
      created++;
    }
    return created;
  }

  /**
   * Siembra additiva por ciclo para un nivel cuyos datos están anclados a Cycle (Infantil/Primaria):
   * para cada saber de cada bloque de cada área, resuelve el Cycle real vía `resolveCycleId` y
   * duplica el saber en todos los course-subjects de mismo nombre (área) que caen en ese ciclo.
   */
  private async seedCycleShapedAreas(
    levelCode: EducationalLevelCode,
    areas: any[],
    resolveCycleId: (item: any, cycleByOrder: Map<number, Cycle>) => Cycle | undefined,
    skippedEmptyAreas: string[],
  ): Promise<number> {
    const level = await this.levelRepo.findOne({ where: { code: levelCode } });
    if (!level) {
      this.logger.warn(`Nivel ${levelCode} no encontrado; se salta`);
      return 0;
    }
    const cycles = await this.cycleRepo.find({
      where: { educationalLevel: { id: level.id } },
      relations: ['educationalLevel'],
      order: { order: 'ASC' },
    });
    const cycleByOrder = new Map<number, Cycle>(cycles.map((c) => [c.order, c]));

    let created = 0;
    for (const area of areas) {
      try {
        let areaCreated = 0;
        for (const block of area.knowledgeBlocks || []) {
          for (const item of block.items || []) {
            const cyc = resolveCycleId(item, cycleByOrder);
            if (!cyc) continue;
            const courses = await this.subjectRepo
              .createQueryBuilder('s')
              .innerJoin('courses', 'c', 'c.id = s.courseId')
              .where('s.name = :n', { n: area.areaName })
              .andWhere('c.cycleId = :cy', { cy: cyc.id })
              .select('s.id', 'id')
              .getRawMany();
            areaCreated += await this.upsertSaberForCourses(
              { code: item.code, description: item.description, cycleId: cyc.id, block: block.letter, title: block.title },
              courses.map((x) => ({ id: x.id })),
            );
          }
        }
        if (areaCreated === 0) this.logger.log(`Área ${area.areaName} (${levelCode}): 0 creados (ya sembrada o sin cursos)`);
        created += areaCreated;
      } catch (e) {
        skippedEmptyAreas.push(`${levelCode}:${area.areaName}`);
        this.logger.warn(`Área ${area.areaName} (${levelCode}) falló: ${(e as any)?.message}`);
      }
    }
    return created;
  }

  async reseedCycles(): Promise<{
    reanchored: number;
    created: number;
    skippedEmptyAreas: string[];
    subjectsWithSaberesBefore: number;
    subjectsWithSaberesAfter: number;
  }> {
    const before = await this.countSubjectsWithSaberes();
    // 1) Re-anclaje PRIMERO (mueve las mal ubicadas a un curso correcto; conserva referencias).
    const reanchored = await this.reanchorMisplaced();

    // 2) Siembra additiva por etapa.
    let created = 0;
    const skippedEmptyAreas: string[] = [];

    // PRIMARIA: cada saber declara su propio ciclo (`item.cycle`: PRIMER/SEGUNDO/TERCER).
    created += await this.seedCycleShapedAreas(
      EducationalLevelCode.PRIMARIA,
      PRIMARIA_AREAS,
      (item, cycleByOrder) => cycleByOrder.get(CYCLE_KEY_TO_ORDER[item.cycle]),
      skippedEmptyAreas,
    );

    // INFANTIL: los datos cubren SOLO el Segundo Ciclo (no hay campo `cycle` por item, a
    // diferencia de Primaria); se resuelve el ciclo "Segundo Ciclo" dentro del propio mapa de
    // ciclos de Infantil (mismo criterio que infantil-navarra.seed.ts: nombre contiene "Segundo",
    // o el de mayor order como fallback).
    created += await this.seedCycleShapedAreas(
      EducationalLevelCode.INFANTIL,
      INFANTIL_AREAS,
      (_item, cycleByOrder) => {
        const all = Array.from(cycleByOrder.values());
        return all.find((c) => c.name.includes('Segundo')) ?? all[all.length - 1];
      },
      skippedEmptyAreas,
    );

    // SECUNDARIA (ESO) NO se procesa en este reseed de CICLOS, a propósito: su modelo ancla
    // los saberes por `courseId` directo con un único `subject` fijo por área para toda la
    // etapa (secundaria-navarra.seed.ts ya reparte 1º-4º ESO vía el campo `course` de cada
    // item; confirmado en BD que el 100% de sus filas tiene cycleId NULL / courseId NOT NULL).
    // No existe aquí el problema que este servicio corrige (un solo curso concentrando los
    // saberes de varios cursos de un mismo Cycle), por lo que no hay nada que reanclar ni que
    // repartir vía Cycle para Secundaria.

    const after = await this.countSubjectsWithSaberes();
    this.logger.log(`Reseed saberes: reanchored=${reanchored} created=${created} subjectsConSaberes ${before}→${after}`);
    return { reanchored, created, skippedEmptyAreas, subjectsWithSaberesBefore: before, subjectsWithSaberesAfter: after };
  }
}
