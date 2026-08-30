import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CriterionBasicKnowledge, CriterionKnowledgeStatus } from '../../criterion-knowledge/entities/criterion-basic-knowledge.entity';
import { WorkBasicKnowledgeAssessmentService } from './work-basic-knowledge-assessment.service';
import { RubricCriterionKnowledgeService } from '../../rubric-criterion-knowledge/services/rubric-criterion-knowledge.service';
import { ThreeState, numericToStateValue, rollUpCriterionState, proportionalMean } from './saber-rollup.util';
import { LEVELS3_DEFAULT_MAPPING } from '../entities/criterion-assessment.entity';

export interface AutoEvaluateForWorkParams {
  workId: string;
  workType: string;
  studentId: string;
  overallPercentage: number | null;
  overallLevelValue?: ThreeState;
  rubricCriteriaScores?: Array<{ criterionId: string; score: number }>;
  maxLevelScoreValue?: number;
}

interface DerivedSaberMark {
  basicKnowledgeId: string;
  levelValue: string;
  /** Score proporcional 0–100 (Q7): banda real de rúbrica, o overallPercentage real en el fallback. */
  numericScore: number;
}

@Injectable()
export class SaberAutoEvaluationService {
  private readonly logger = new Logger(SaberAutoEvaluationService.name);

  constructor(
    @InjectRepository(CriterionBasicKnowledge) private readonly criterionLinkRepo: Repository<CriterionBasicKnowledge>,
    private readonly wbkaService: WorkBasicKnowledgeAssessmentService,
    private readonly rubricCriterionKnowledgeService: RubricCriterionKnowledgeService,
  ) {}

  /** Deriva y guarda automáticamente el nivel de logro de cada saber etiquetado a un trabajo,
   *  a partir de la puntuación obtenida. Fail-soft: nunca lanza, solo registra un warning. */
  async autoEvaluateForWork(params: AutoEvaluateForWorkParams): Promise<void> {
    try {
      const criterionIds = await this.wbkaService.getWorkCriterionIds(params.workId, params.workType);
      const coarseSaberIds = new Set<string>();
      if (criterionIds.length) {
        const links = await this.criterionLinkRepo.find({
          where: { evaluationCriterionId: In(criterionIds), status: CriterionKnowledgeStatus.CONFIRMED },
        });
        for (const l of links) coarseSaberIds.add(l.basicKnowledgeId);
      }

      // Camino granular (Q7 proporcional): guardamos el % REAL de banda por saber (numericScore),
      // no el estado colapsado. Un saber tocado por varios criterios de rúbrica en el mismo
      // trabajo → media de sus % (y el levelValue de 3 estados se deriva de esa media, retrocompat).
      const granularPct = new Map<string, number[]>();
      if (params.rubricCriteriaScores?.length && params.maxLevelScoreValue) {
        for (const { criterionId, score } of params.rubricCriteriaScores) {
          const saberes = await this.rubricCriterionKnowledgeService.getConfirmedForCriterion(criterionId);
          if (!saberes.length) continue;
          const pct = Math.max(0, Math.min(100, (score / params.maxLevelScoreValue) * 100));
          for (const s of saberes) {
            coarseSaberIds.delete(s.id);
            const arr = granularPct.get(s.id) ?? [];
            arr.push(pct);
            granularPct.set(s.id, arr);
          }
        }
      }

      const marks: DerivedSaberMark[] = [];
      for (const [saberId, pcts] of granularPct) {
        const numericScore = proportionalMean(pcts)!; // pcts siempre tiene ≥1 elemento aquí
        const levelValue = rollUpCriterionState([numericToStateValue(numericScore)])!;
        marks.push({ basicKnowledgeId: saberId, levelValue, numericScore });
      }

      if (coarseSaberIds.size) {
        // Fallback grueso (Q7 proporcional): también al % real del trabajo, no al escalón,
        // cuando lo tenemos; si solo hay overallLevelValue (p.ej. emoji), no hay dato más fino.
        const fallbackLevel = params.overallLevelValue
          ?? (params.overallPercentage !== null ? rollUpCriterionState([numericToStateValue(params.overallPercentage)]) : null);
        if (fallbackLevel) {
          const fallbackNumeric = params.overallPercentage !== null
            ? Math.max(0, Math.min(100, params.overallPercentage))
            : LEVELS3_DEFAULT_MAPPING[fallbackLevel];
          for (const saberId of coarseSaberIds) {
            marks.push({ basicKnowledgeId: saberId, levelValue: fallbackLevel, numericScore: fallbackNumeric });
          }
        }
      }

      if (!marks.length) return;

      await this.wbkaService.autoUpsert({
        workId: params.workId,
        workType: params.workType,
        studentId: params.studentId,
        marks,
      } as any);
    } catch (e) {
      this.logger.warn(`Auto-evaluación de saberes falló (work=${params.workId}, student=${params.studentId}): ${(e as any)?.message}`);
    }
  }
}
