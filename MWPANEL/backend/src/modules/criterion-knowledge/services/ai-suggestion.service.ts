import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { CandidatePoolService } from './candidate-pool.service';
import { CriterionBasicKnowledge, CriterionKnowledgeStatus, CriterionKnowledgeSource } from '../entities/criterion-basic-knowledge.entity';
import { EvaluationCriterion } from '../../competencies/entities/evaluation-criterion.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';
import { SystemSetting } from '../../settings/entities/system-setting.entity';
import { PUBLIC_PLATFORM_URL } from '../../../common/utils/platform-url';

const LEXICAL_THRESHOLD = 0.25;
const OPENROUTER_MODEL = 'google/gemini-2.5-flash';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

@Injectable()
export class AiSuggestionService {
  private readonly logger = new Logger(AiSuggestionService.name);
  constructor(
    private readonly pool: CandidatePoolService,
    @InjectRepository(CriterionBasicKnowledge) private readonly linkRepo: Repository<CriterionBasicKnowledge>,
    @InjectRepository(EvaluationCriterion) private readonly criterionRepo: Repository<EvaluationCriterion>,
    private readonly config: ConfigService,
    @InjectRepository(SystemSetting) private readonly settingRepo: Repository<SystemSetting>,
  ) {}

  private tokenize(s: string): Set<string> {
    return new Set(
      (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/)
        .filter((w) => w.length > 3),
    );
  }

  lexicalScore(a: string, b: string): number {
    const ta = this.tokenize(a); const tb = this.tokenize(b);
    if (ta.size === 0 || tb.size === 0) return 0;
    let inter = 0;
    for (const t of ta) if (tb.has(t)) inter++;
    return inter / Math.min(ta.size, tb.size); // overlap coefficient (simétrico-acotado)
  }

  private async getOpenRouterApiKey(): Promise<string> {
    try {
      const setting = await this.settingRepo.findOne({ where: { key: 'openrouter_api_key' } });
      if (setting?.value) return setting.value;
    } catch {
      // ignore DB errors, fall through to env
    }
    return this.config.get<string>('OPENROUTER_API_KEY', '');
  }

  async suggestForCriterion(criterion: EvaluationCriterion, candidates: BasicKnowledge[]): Promise<{ basicKnowledgeId: string; confidence: number }[]> {
    if (candidates.length === 0) return [];
    const apiKey = await this.getOpenRouterApiKey();
    if (apiKey) {
      try {
        return await this.suggestWithOpenRouter(criterion, candidates);
      } catch (e: any) {
        this.logger.warn(`IA no disponible, fallback léxico: ${e?.message}`);
      }
    }
    return this.suggestLexical(criterion, candidates);
  }

  private suggestLexical(criterion: EvaluationCriterion, candidates: BasicKnowledge[]): { basicKnowledgeId: string; confidence: number }[] {
    return candidates
      .map((k) => ({ basicKnowledgeId: k.id, confidence: Number(this.lexicalScore(criterion.description, `${(k as any).title} ${k.description}`).toFixed(3)) }))
      .filter((r) => r.confidence >= LEXICAL_THRESHOLD);
  }

  private async suggestWithOpenRouter(criterion: EvaluationCriterion, candidates: BasicKnowledge[]): Promise<{ basicKnowledgeId: string; confidence: number }[]> {
    const apiKey = await this.getOpenRouterApiKey();
    const list = candidates.map((k) => ({ id: k.id, code: (k as any).code, description: `${(k as any).title}: ${k.description}`.slice(0, 300) }));
    const prompt = `Criterio de evaluación LOMLOE: "${criterion.description}". ` +
      `De la siguiente lista de saberes básicos del área, indica cuáles evalúa ese criterio. ` +
      `Saberes: ${JSON.stringify(list)}. ` +
      `Devuelve SOLO un JSON: {"matches":[{"id":"<id del saber>","confidence":<0..1>}]}. ` +
      `Incluye solo los saberes realmente relacionados (puede ser ninguno).`;
    const response = await axios.post(
      OPENROUTER_URL,
      {
        model: OPENROUTER_MODEL,
        messages: [
          { role: 'system', content: 'Eres un experto en currículo LOMLOE español. Relacionas criterios de evaluación con saberes básicos. Devuelve solo JSON válido.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 4000,
        temperature: 0.2,
        response_format: { type: 'json_object' },
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': PUBLIC_PLATFORM_URL,
          'X-Title': 'MW Panel - Criterion Suggestions',
        },
        timeout: 20000,
      },
    );
    const text: string = response.data?.choices?.[0]?.message?.content ?? '';
    const a = text.indexOf('{'); const b = text.lastIndexOf('}');
    const parsed = a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : { matches: [] };
    const validIds = new Set(candidates.map((k) => k.id));
    return (parsed.matches || [])
      .filter((m: any) => validIds.has(m.id))
      .map((m: any) => ({ basicKnowledgeId: m.id, confidence: Math.max(0, Math.min(1, Number(m.confidence) || 0)) }));
  }

  async suggestSaberesForText(text: string, candidates: BasicKnowledge[]): Promise<{ basicKnowledgeId: string; confidence: number }[]> {
    if (!text || candidates.length === 0) return [];
    const apiKey = await this.getOpenRouterApiKey();
    if (apiKey) {
      const list = candidates.map((k) => ({ id: k.id, code: (k as any).code, description: `${(k as any).title}: ${k.description}`.slice(0, 300) }));
      const prompt = `Descripción/rúbrica de un TRABAJO escolar (actividad/tarea/examen): "${text.slice(0, 2000)}". ` +
        `De la siguiente lista de saberes básicos LOMLOE del área, indica cuáles EVALÚA ese trabajo. ` +
        `Saberes: ${JSON.stringify(list)}. ` +
        `Devuelve SOLO un JSON: {"matches":[{"id":"<id del saber>","confidence":<0..1>}]}. ` +
        `Incluye solo los saberes realmente evaluados (puede ser ninguno).`;
      // Timeout amplio + 1 reintento: con muchos candidatos Gemini a veces tarda >20s y
      // devolvía vacío (flaky). 45s + reintento hace fiable el suggest-all del profesor.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await axios.post(OPENROUTER_URL, {
            model: OPENROUTER_MODEL,
            messages: [
              { role: 'system', content: 'Eres un experto en currículo LOMLOE español. Relacionas trabajos de aula con saberes básicos. Devuelve solo JSON válido.' },
              { role: 'user', content: prompt },
            ],
            max_tokens: 4000, temperature: 0.2, response_format: { type: 'json_object' },
          }, {
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}`, 'HTTP-Referer': PUBLIC_PLATFORM_URL, 'X-Title': 'MW Panel - Work Tagging' },
            timeout: 45000,
          });
          const raw: string = response.data?.choices?.[0]?.message?.content ?? '';
          const a = raw.indexOf('{'); const b = raw.lastIndexOf('}');
          const parsed = a >= 0 && b > a ? JSON.parse(raw.slice(a, b + 1)) : { matches: [] };
          const validIds = new Set(candidates.map((k) => k.id));
          return (parsed.matches || []).filter((m: any) => validIds.has(m.id))
            .map((m: any) => ({ basicKnowledgeId: m.id, confidence: Math.max(0, Math.min(1, Number(m.confidence) || 0)) }));
        } catch (e: any) {
          if (attempt === 0) continue;
          this.logger.warn(`IA no disponible (work tagging), fallback léxico: ${e?.message}`);
        }
      }
    }
    // fallback léxico
    return candidates.map((k) => ({ basicKnowledgeId: k.id, confidence: Number(this.lexicalScore(text, `${(k as any).title} ${k.description}`).toFixed(3)) }))
      .filter((r) => r.confidence >= 0.25);
  }

  async suggestForSubject(subjectName: string, scope: { scopeType: 'cycle' | 'course'; scopeId: string }, userId: string): Promise<{ criteriaProcessed: number; suggestionsCreated: number; aiUsed: boolean }> {
    const apiKey = await this.getOpenRouterApiKey();
    const aiUsed = !!apiKey;
    // criterios del área en ese ámbito
    const where: any = scope.scopeType === 'cycle' ? { cycleId: scope.scopeId } : { courseId: scope.scopeId };
    const criteria = await this.criterionRepo.find({
      where, relations: ['specificCompetency', 'specificCompetency.subject'],
    });
    const inArea = criteria.filter((c) => (c.specificCompetency as any)?.subject?.name === subjectName);
    let suggestionsCreated = 0;
    for (const criterion of inArea) {
      const candidates = await this.pool.getCandidates(criterion.id);
      const matches = await this.suggestForCriterion(criterion, candidates);
      for (const m of matches) {
        const existing = await this.linkRepo.findOne({ where: { evaluationCriterionId: criterion.id, basicKnowledgeId: m.basicKnowledgeId } });
        if (existing) continue; // no pisar confirmados/rechazados/sugeridos previos
        await this.linkRepo.save(this.linkRepo.create({
          evaluationCriterionId: criterion.id,
          basicKnowledgeId: m.basicKnowledgeId,
          status: CriterionKnowledgeStatus.SUGGESTED,
          source: CriterionKnowledgeSource.AI,
          confidence: m.confidence,
          createdBy: userId,
        }));
        suggestionsCreated++;
      }
    }
    return { criteriaProcessed: inArea.length, suggestionsCreated, aiUsed };
  }

  async generateRubricFromExamText(examText: string): Promise<{ name: string; criteria: { name: string; description: string; descriptors: string[]; weight: number }[] }> {
    const apiKey = await this.getOpenRouterApiKey();
    if (!apiKey) {
      throw new BadRequestException('No hay clave de IA configurada para generar la rúbrica');
    }
    const clipped = (examText || '').slice(0, 12000); // acota el prompt
    const prompt =
      'A partir del TEXTO de una prueba/examen escolar, genera una RÚBRICA de evaluación. ' +
      'Crea UN criterio por cada pregunta o apartado evaluable de la prueba. ' +
      'Para CADA criterio da exactamente 5 descriptores, uno por banda en este orden: ' +
      'Nulo, Mejorable, Aceptable, Bueno, Excelente (de peor a mejor desempeño). ' +
      'Además, asigna a cada criterio un "peso" entre 0 y 1 según su COMPLEJIDAD/importancia ' +
      '(los criterios más complejos pesan más); los pesos de todos los criterios deben sumar aproximadamente 1. ' +
      'Los descriptores deben ser concretos y observables. ' +
      'Devuelve SOLO un JSON con esta forma exacta: ' +
      '{"nombre":"<título breve>","criterios":[{"nombre":"<criterio>","descripcion":"<qué evalúa>","peso":<0..1>,"descriptores":["<nulo>","<mejorable>","<aceptable>","<bueno>","<excelente>"]}]}. ' +
      `TEXTO DE LA PRUEBA:\n${clipped}`;
    let content = '';
    try {
      const response = await axios.post(
        OPENROUTER_URL,
        {
          model: OPENROUTER_MODEL,
          messages: [
            { role: 'system', content: 'Eres un experto en evaluación educativa LOMLOE. Generas rúbricas claras. Devuelve solo JSON válido.' },
            { role: 'user', content: prompt },
          ],
          max_tokens: 8000,
          temperature: 0.3,
          response_format: { type: 'json_object' },
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': PUBLIC_PLATFORM_URL,
            'X-Title': 'MW Panel - Rubric from PDF',
          },
          timeout: 55000,
        },
      );
      content = response.data?.choices?.[0]?.message?.content ?? '';
    } catch (e) {
      this.logger.warn(`generateRubricFromExamText IA fallo: ${(e as Error)?.message}`);
      throw new BadRequestException('La IA no pudo procesar el PDF. Inténtalo de nuevo.');
    }
    const a = content.indexOf('{');
    const b = content.lastIndexOf('}');
    let parsed: any = null;
    try {
      parsed = a >= 0 && b > a ? JSON.parse(content.slice(a, b + 1)) : null;
    } catch {
      parsed = null;
    }
    const criterios = Array.isArray(parsed?.criterios) ? parsed.criterios : [];
    if (!criterios.length) {
      throw new BadRequestException('No se pudo generar la rúbrica a partir del PDF');
    }
    const criteria = criterios
      .filter((c: any) => c && (c.nombre || c.name))
      .map((c: any) => {
        const desc = Array.isArray(c.descriptores) ? c.descriptores : (Array.isArray(c.descriptors) ? c.descriptors : []);
        const five = [0, 1, 2, 3, 4].map((i) => String(desc[i] ?? '').trim());
        const w = Number(c.peso ?? c.weight);
        return {
          name: String(c.nombre || c.name).trim(),
          description: String(c.descripcion || c.description || '').trim(),
          descriptors: five,
          weight: isFinite(w) && w > 0 ? w : 0,
        };
      });
    if (!criteria.length) {
      throw new BadRequestException('No se pudo generar la rúbrica a partir del PDF');
    }
    return { name: String(parsed?.nombre || parsed?.name || 'Rúbrica generada').trim(), criteria };
  }

  async assignComplexityWeights(criteria: { name: string; description?: string }[]): Promise<number[]> {
    const n = criteria.length;
    if (n === 0) return [];
    if (n === 1) return [1];
    const uniform = () => {
      const { normalizeWeightsExact } = require('../../activities/utils/weight-normalize');
      return normalizeWeightsExact(criteria.map(() => 1));
    };
    const apiKey = await this.getOpenRouterApiKey();
    if (!apiKey) return uniform();
    const list = criteria.map((c, i) => `${i}: ${c.name}${c.description ? ' — ' + c.description : ''}`).join('\n');
    const prompt =
      'Eres experto en evaluación. Asigna a cada criterio de rúbrica un PESO entre 0 y 1 según su COMPLEJIDAD e importancia ' +
      '(más complejo = más peso). Devuelve SOLO un JSON {"pesos":[{"i":<índice>,"peso":<0..1>}]} con un objeto por criterio.\n' +
      `CRITERIOS:\n${list}`;
    try {
      const response = await axios.post(
        OPENROUTER_URL,
        { model: OPENROUTER_MODEL, messages: [
          { role: 'system', content: 'Devuelve solo JSON válido.' },
          { role: 'user', content: prompt },
        ], max_tokens: 2000, temperature: 0.2, response_format: { type: 'json_object' } },
        { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': PUBLIC_PLATFORM_URL, 'X-Title': 'MW Panel - Rubric Weights' }, timeout: 55000 },
      );
      const content = response.data?.choices?.[0]?.message?.content ?? '';
      const a = content.indexOf('{'); const b = content.lastIndexOf('}');
      const parsed = a >= 0 && b > a ? JSON.parse(content.slice(a, b + 1)) : null;
      const arr = Array.isArray(parsed?.pesos) ? parsed.pesos : [];
      const raw = new Array(n).fill(0);
      for (const p of arr) {
        const idx = Number(p?.i); const val = Number(p?.peso);
        if (Number.isInteger(idx) && idx >= 0 && idx < n && isFinite(val) && val > 0) raw[idx] = val;
      }
      const { normalizeWeightsExact } = require('../../activities/utils/weight-normalize');
      const hasAny = raw.some((x) => x > 0);
      return hasAny ? normalizeWeightsExact(raw) : uniform();
    } catch (e) {
      this.logger?.warn?.(`assignComplexityWeights fallo: ${(e as Error)?.message}`);
      return uniform();
    }
  }
}
