import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  RubricCriterionBasicKnowledge, RubricCriterionKnowledgeStatus, RubricCriterionKnowledgeSource,
} from '../entities/rubric-criterion-basic-knowledge.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';
import { EvaluationCriterion } from '../../competencies/entities/evaluation-criterion.entity';
import {
  CriterionBasicKnowledge, CriterionKnowledgeStatus,
} from '../../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { AiSuggestionService } from '../../criterion-knowledge/services/ai-suggestion.service';
import { RubricCriterion } from '../../activities/entities/rubric-criterion.entity';
import { Rubric } from '../../activities/entities/rubric.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Subject } from '../../students/entities/subject.entity';
import { normalizeWeightsExact } from '../../activities/utils/weight-normalize';

@Injectable()
export class RubricCriterionKnowledgeService {
  constructor(
    @InjectRepository(RubricCriterionBasicKnowledge) private readonly linkRepo: Repository<RubricCriterionBasicKnowledge>,
    @InjectRepository(BasicKnowledge) private readonly bkRepo: Repository<BasicKnowledge>,
    @InjectRepository(RubricCriterion) private readonly criteriaRepo: Repository<RubricCriterion>,
    @InjectRepository(Rubric) private readonly rubricRepo: Repository<Rubric>,
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
    @InjectRepository(Subject) private readonly subjectRepo: Repository<Subject>,
    @InjectRepository(CriterionBasicKnowledge) private readonly criterionKnowledgeRepo: Repository<CriterionBasicKnowledge>,
    @InjectRepository(EvaluationCriterion) private readonly evaluationCriterionRepo: Repository<EvaluationCriterion>,
    private readonly ai: AiSuggestionService,
  ) {}

  /**
   * Resuelve courseIds/cycleIds del grupo(s) al que pertenece la subjectAssignment
   * del rubric dado. Replica exactamente el patrón de
   * ApplicableCriteriaService.getForAssignment: classGroups -> courses -> cycle.
   * Fail-soft: cualquier fallo (rubricId ausente, rubric/assignment inexistente,
   * assignment sin grupos) devuelve un contexto vacío en vez de lanzar, para que
   * el catálogo caiga al comportamiento legacy (solo el subject pedido).
   */
  async resolveCourseContext(rubricId?: string): Promise<{ courseIds: string[]; cycleIds: string[] }> {
    const empty = { courseIds: [], cycleIds: [] };
    try {
      if (!rubricId) return empty;
      const rubric = await this.rubricRepo.findOne({ where: { id: rubricId } });
      const saId = (rubric as any)?.subjectAssignmentId;
      if (!saId) return empty;
      const assignment = await this.assignmentRepo.findOne({
        where: { id: saId },
        relations: ['classGroups', 'classGroups.courses', 'classGroups.courses.cycle'],
      });
      const courseIds = new Set<string>();
      const cycleIds = new Set<string>();
      for (const g of ((assignment as any)?.classGroups || [])) {
        for (const c of (g.courses || [])) {
          if (c.id) courseIds.add(c.id);
          if (c.cycle?.id) cycleIds.add(c.cycle.id);
        }
      }
      return { courseIds: [...courseIds], cycleIds: [...cycleIds] };
    } catch {
      return empty;
    }
  }

  async getConfirmedForCriterion(rubricCriterionId: string): Promise<{ id: string; code: string; title: string }[]> {
    const links = await this.linkRepo.find({ where: { rubricCriterionId, status: RubricCriterionKnowledgeStatus.CONFIRMED } });
    if (links.length === 0) return [];
    const saberIds = links.map((l) => l.basicKnowledgeId);
    const saberes = await this.bkRepo.find({ where: { id: In(saberIds) } });
    return saberes.map((s) => ({ id: s.id, code: s.code, title: s.title }));
  }

  /**
   * Detalle enriquecido para la celda del cuaderno/rúbrica: para un criterio de
   * rúbrica dado, devuelve los saberes confirmados (con título+descripción, para
   * desambiguar saberes que comparten título) y los criterios de evaluación
   * LOMLOE que esos saberes evalúan (vía criterion_basic_knowledge confirmado),
   * dejando visible la conexión saber↔criterio en ambos sentidos.
   * Fail-soft: cualquier fallo o ausencia de datos devuelve arrays vacíos.
   */
  async getDetailForCriterion(rubricCriterionId: string): Promise<{
    saberes: { id: string; code: string; title: string; description: string; criterionCodes: string[] }[];
    criteria: { id: string; code: string; description: string; saberCodes: string[] }[];
  }> {
    const empty = { saberes: [], criteria: [] };
    try {
      const links = await this.linkRepo.find({
        where: { rubricCriterionId, status: RubricCriterionKnowledgeStatus.CONFIRMED },
      });
      if (links.length === 0) return empty;
      const saberIds = links.map((l) => l.basicKnowledgeId);
      const saberes = await this.bkRepo.find({ where: { id: In(saberIds) } });
      if (saberes.length === 0) return empty;

      // Un mismo saber (mismo `code`) existe como VARIAS filas (una por curso/ciclo tras la
      // siembra). El enlace saber↔criterio LOMLOE (criterion_basic_knowledge) puede estar en
      // OTRA copia que la enlazada a la rúbrica, así que derivamos los criterios por CÓDIGO de
      // saber (no por id exacto), resolviendo todas las copias. Se restringe a la misma familia
      // de asignatura (por nombre) para no colisionar códigos entre áreas distintas.
      const codes = [...new Set(saberes.map((s) => s.code))];
      const saberSubjectIds = [...new Set(saberes.map((s) => (s as any).subjectId).filter(Boolean))];
      const subs = saberSubjectIds.length
        ? await this.subjectRepo.find({ where: { id: In(saberSubjectIds) } })
        : [];
      const names = [...new Set(subs.map((s) => (s as any).name).filter(Boolean))];
      const familySubjects = names.length
        ? await this.subjectRepo.find({ where: { name: In(names) } })
        : [];
      const familySubjectIds = familySubjects.map((s) => s.id);
      const allCopies = familySubjectIds.length
        ? await this.bkRepo.find({ where: { code: In(codes), subjectId: In(familySubjectIds) } })
        : await this.bkRepo.find({ where: { code: In(codes) } });
      const codeByCopyId = new Map(allCopies.map((c) => [c.id, c.code]));
      const allCopyIds = allCopies.map((c) => c.id);

      const ckLinks = await this.criterionKnowledgeRepo.find({
        where: { basicKnowledgeId: In(allCopyIds), status: CriterionKnowledgeStatus.CONFIRMED },
      });

      const criterionIds = [...new Set(ckLinks.map((l) => l.evaluationCriterionId))];
      const evaluationCriteria = criterionIds.length > 0
        ? await this.evaluationCriterionRepo.find({ where: { id: In(criterionIds) } })
        : [];
      const criterionById = new Map(evaluationCriteria.map((c) => [c.id, c]));

      // code de saber -> Set(criterionCode)
      const criterionCodesBySaberCode = new Map<string, Set<string>>();
      // criterionId -> Set(saberCode)
      const saberCodesByCriterion = new Map<string, Set<string>>();
      for (const l of ckLinks) {
        const ec = criterionById.get(l.evaluationCriterionId);
        const saberCode = codeByCopyId.get(l.basicKnowledgeId);
        if (!ec || !saberCode) continue;
        if (!criterionCodesBySaberCode.has(saberCode)) criterionCodesBySaberCode.set(saberCode, new Set());
        criterionCodesBySaberCode.get(saberCode)!.add(ec.code);
        if (!saberCodesByCriterion.has(l.evaluationCriterionId)) saberCodesByCriterion.set(l.evaluationCriterionId, new Set());
        saberCodesByCriterion.get(l.evaluationCriterionId)!.add(saberCode);
      }

      const saberesOut = saberes.map((s) => ({
        id: s.id,
        code: s.code,
        title: s.title,
        description: s.description || '',
        criterionCodes: [...(criterionCodesBySaberCode.get(s.code) || new Set<string>())],
      }));

      // Los criterios LOMLOE también existen como varias filas con el MISMO code (copias por
      // curso/ciclo). Deduplicar por code, fusionando los saberCodes de todas las copias.
      const criteriaByCode = new Map<string, { id: string; code: string; description: string; saberCodes: Set<string> }>();
      for (const ec of evaluationCriteria) {
        const forThis = saberCodesByCriterion.get(ec.id) || new Set<string>();
        const existing = criteriaByCode.get(ec.code);
        if (existing) {
          for (const sc of forThis) existing.saberCodes.add(sc);
          if (!existing.description && ec.description) existing.description = ec.description;
        } else {
          criteriaByCode.set(ec.code, { id: ec.id, code: ec.code, description: ec.description || '', saberCodes: new Set(forThis) });
        }
      }
      const criteriaOut = [...criteriaByCode.values()].map((c) => ({
        id: c.id,
        code: c.code,
        description: c.description,
        saberCodes: [...c.saberCodes],
      }));

      return { saberes: saberesOut, criteria: criteriaOut };
    } catch {
      return empty;
    }
  }

  async replaceLinks(rubricCriterionId: string, basicKnowledgeIds: string[], userId: string): Promise<void> {
    const existing = await this.linkRepo.find({ where: { rubricCriterionId } });
    const keepIds = new Set(basicKnowledgeIds);
    const toRemove = existing.filter((l) => !keepIds.has(l.basicKnowledgeId));
    if (toRemove.length > 0) {
      await this.linkRepo.delete({ id: In(toRemove.map((l) => l.id)) });
    }
    const existingByBasicKnowledgeId = new Map(existing.map((l) => [l.basicKnowledgeId, l]));
    for (const basicKnowledgeId of basicKnowledgeIds) {
      const row = existingByBasicKnowledgeId.get(basicKnowledgeId);
      if (row) {
        if (row.status !== RubricCriterionKnowledgeStatus.CONFIRMED || row.source !== RubricCriterionKnowledgeSource.MANUAL) {
          row.status = RubricCriterionKnowledgeStatus.CONFIRMED;
          row.source = RubricCriterionKnowledgeSource.MANUAL;
          row.createdBy = userId;
          await this.linkRepo.save(row);
        }
        continue;
      }
      await this.linkRepo.save(this.linkRepo.create({
        rubricCriterionId,
        basicKnowledgeId,
        status: RubricCriterionKnowledgeStatus.CONFIRMED,
        source: RubricCriterionKnowledgeSource.MANUAL,
        createdBy: userId,
      }));
    }
  }

  async suggestForCriterion(
    subjectId: string, description: string | undefined, rubricId?: string,
  ): Promise<{ suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] }> {
    const catalog = await this.listBasicKnowledgeForSubject(subjectId, rubricId);
    if (catalog.length === 0 || !description) return { suggestions: [] };
    const candidateIds = catalog.map((c) => c.id);
    const candidates = await this.bkRepo.find({ where: { id: In(candidateIds) } });
    const matches = await this.ai.suggestSaberesForText(description, candidates);
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const suggestions = matches
      .sort((a, b) => b.confidence - a.confidence)
      .map((m) => {
        const s = byId.get(m.basicKnowledgeId);
        return { basicKnowledgeId: m.basicKnowledgeId, code: s?.code, name: s?.title ?? '', confidence: m.confidence };
      });
    return { suggestions };
  }

  /**
   * Catálogo de saberes básicos disponibles para tagging en una rúbrica.
   * Sin rubricId (o sin contexto de curso resoluble) mantiene el comportamiento
   * legacy: solo los saberes colgados del subjectId pedido. Con contexto (ESO:
   * courseIds; Infantil/Primaria: cycleIds) agrega por NOMBRE de asignatura
   * (todas las variantes MAT-1ESO..MAT-4ESO comparten nombre) y filtra por
   * curso/ciclo — mismo patrón que ApplicableCriteriaService.getForAssignment.
   *
   * Degradación agraciada: si el filtro curso/ciclo (o el legacy "own" cuando no
   * hay contexto) deja el catálogo VACÍO, en vez de devolver [] (lo que impide que
   * la IA se ejecute nunca) se cae a la agregación completa por nombre — mismo
   * asignatura por NOMBRE, sin filtrar por curso/ciclo. Esto puede pasar cuando el
   * subjectId pedido no corresponde al mismo nivel/curso que el grupo de la rúbrica
   * (p.ej. el frontend cae a otra asignatura de la lista "con saberes" si la propia
   * del rubric aún no tiene ninguno). Preferimos candidatos algo más amplios (que
   * luego la IA filtra por relevancia) a no tener ninguno.
   */
  async listBasicKnowledgeForSubject(subjectId: string, rubricId?: string): Promise<{ id: string; code: string; title: string; description: string }[]> {
    const ctx = await this.resolveCourseContext(rubricId);
    const hasContext = ctx.courseIds.length > 0 || ctx.cycleIds.length > 0;
    if (!hasContext) {
      const own = await this.bkRepo.find({ where: { subjectId }, order: { order: 'ASC' } });
      if (own.length > 0) return own.map((s) => ({ id: s.id, code: s.code, title: s.title, description: s.description || '' }));
      return this.listBasicKnowledgeByNameAggregated(subjectId);
    }
    const picked = await this.subjectRepo.findOne({ where: { id: subjectId } });
    const name = (picked as any)?.name;
    if (!name) return [];
    const sameName = await this.subjectRepo.find({ where: { name } });
    const subjectIds = sameName.map((s) => s.id);
    const rows = await this.bkRepo.find({ where: { subjectId: In(subjectIds) }, order: { order: 'ASC' } });
    const filtered = rows.filter((r: any) =>
      (r.courseId && ctx.courseIds.includes(r.courseId)) ||
      (r.cycleId && ctx.cycleIds.includes(r.cycleId)),
    );
    if (filtered.length === 0) {
      return this.dedupByIdentity(rows);
    }
    // Dedup por IDENTIDAD del saber (code+cycleId+courseId), NO por row id: tras la
    // siembra por ciclo, un saber de Primaria existe como fila DISTINTA en cada uno de
    // los 2 cursos del ciclo (mismo code/cycleId, distinto subjectId), así que agregar por
    // nombre lo duplicaría. Colapsar esas copias a una sola entrada. En ESO no hay
    // duplicación (una fila por code+courseId en el subject canónico) → se conservan tal cual.
    return this.dedupByIdentity(filtered);
  }

  /**
   * Fallback de última instancia: agrega TODOS los saberes de todas las asignaturas
   * que comparten NOMBRE con subjectId, sin ningún filtro de curso/ciclo. Solo se usa
   * cuando ni el filtro curso/ciclo ni el legacy "own" dejaron nada — así el método
   * solo devuelve vacío cuando la asignatura (por nombre) no tiene saberes en absoluto.
   */
  private async listBasicKnowledgeByNameAggregated(subjectId: string): Promise<{ id: string; code: string; title: string; description: string }[]> {
    const picked = await this.subjectRepo.findOne({ where: { id: subjectId } });
    const name = (picked as any)?.name;
    if (!name) return [];
    const sameName = await this.subjectRepo.find({ where: { name } });
    const subjectIds = sameName.map((s) => s.id);
    const rows = await this.bkRepo.find({ where: { subjectId: In(subjectIds) }, order: { order: 'ASC' } });
    return this.dedupByIdentity(rows);
  }

  /**
   * Dedup por IDENTIDAD del saber (code+cycleId+courseId), NO por row id: ver
   * comentario en listBasicKnowledgeForSubject sobre la duplicación por ciclo.
   */
  private dedupByIdentity(rows: BasicKnowledge[]): { id: string; code: string; title: string; description: string }[] {
    const seen = new Set<string>();
    const out: { id: string; code: string; title: string; description: string }[] = [];
    for (const r of rows as any[]) {
      const key = `${r.code}|${r.cycleId ?? ''}|${r.courseId ?? ''}`;
      if (!seen.has(key)) { seen.add(key); out.push({ id: r.id, code: r.code, title: r.title, description: r.description || '' }); }
    }
    return out;
  }

  async suggestForRubric(
    rubricId: string, subjectId: string,
  ): Promise<{ criteria: { rubricCriterionId: string; name: string; order: number; weight: number | null; alreadyLinked: { id: string; code: string; title: string }[]; suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] }[] }> {
    const criteria = await this.criteriaRepo.find({ where: { rubricId }, order: { order: 'ASC' } });
    let weights: number[] = [];
    try {
      weights = await this.ai?.assignComplexityWeights(
        criteria.map((c) => ({ name: c.name, description: c.description || '' })),
      ) ?? [];
    } catch {
      // Las sugerencias siguen siendo útiles aunque el cálculo auxiliar de pesos falle.
      weights = [];
    }
    const results = await Promise.all(criteria.map(async (c, idx) => {
      const alreadyLinked = await this.getConfirmedForCriterion(c.id).catch(() => []);
      let suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] = [];
      try {
        const r = await this.suggestForCriterion(subjectId, c.description || c.name, rubricId);
        suggestions = r.suggestions;
      } catch {
        suggestions = [];
      }
      return { rubricCriterionId: c.id, name: c.name, order: c.order, weight: weights[idx] ?? null, alreadyLinked, suggestions };
    }));
    return { criteria: results };
  }

  async replaceLinksForRubric(
    rubricId: string,
    links: { rubricCriterionId: string; basicKnowledgeIds: string[] }[],
    userId: string,
    weights?: { rubricCriterionId: string; weight: number }[],
  ): Promise<{ saved: number }> {
    let saved = 0;
    for (const l of links) {
      await this.replaceLinks(l.rubricCriterionId, l.basicKnowledgeIds, userId);
      saved++;
    }
    if (weights && weights.length) {
      const crits = await this.criteriaRepo.find({ where: { rubricId }, order: { order: 'ASC' } });
      const byId = new Map(weights.map((w) => [w.rubricCriterionId, Number(w.weight) || 0]));
      const vector = crits.map((c) => byId.get(c.id) ?? 0);
      const norm = normalizeWeightsExact(vector);
      crits.forEach((c, i) => { c.weight = norm[i]; });
      await this.criteriaRepo.save(crits); // actualiza solo weight (resto de campos intactos)
    }
    return { saved };
  }

  // Solo asignaturas con saberes reales (evita las ~21 filas duplicadas vacías
  // por asignatura/curso). Ordenado por count desc para que el frontend pueda
  // preseleccionar la más completa.
  async listSubjectsWithKnowledge(): Promise<{ id: string; name: string; count: number }[]> {
    const rows = await this.bkRepo
      .createQueryBuilder('bk')
      .innerJoin('bk.subject', 's')
      .select('s.id', 'id')
      .addSelect('s.name', 'name')
      .addSelect('COUNT(bk.id)', 'count')
      .groupBy('s.id')
      .addGroupBy('s.name')
      .orderBy('COUNT(bk.id)', 'DESC')
      .getRawMany();
    return rows.map((r) => ({ id: r.id, name: r.name, count: Number(r.count) }));
  }
}
