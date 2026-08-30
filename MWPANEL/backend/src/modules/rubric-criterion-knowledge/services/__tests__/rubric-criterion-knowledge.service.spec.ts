import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RubricCriterionKnowledgeService } from '../rubric-criterion-knowledge.service';
import { RubricCriterionBasicKnowledge, RubricCriterionKnowledgeStatus, RubricCriterionKnowledgeSource } from '../../entities/rubric-criterion-basic-knowledge.entity';
import { BasicKnowledge } from '../../../competencies/entities/basic-knowledge.entity';
import { AiSuggestionService } from '../../../criterion-knowledge/services/ai-suggestion.service';

describe('RubricCriterionKnowledgeService', () => {
  const build = async (repos: any) => {
    const mod = await Test.createTestingModule({
      providers: [
        RubricCriterionKnowledgeService,
        { provide: getRepositoryToken(RubricCriterionBasicKnowledge), useValue: repos.link },
        { provide: getRepositoryToken(BasicKnowledge), useValue: repos.bk },
        { provide: AiSuggestionService, useValue: repos.ai ?? { suggestSaberesForText: jest.fn() } },
      ],
    }).useMocker(() => ({
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn(),
    })).compile();
    return mod.get(RubricCriterionKnowledgeService);
  };

  describe('getConfirmedForCriterion', () => {
    it('devuelve [] si no hay enlaces confirmados', async () => {
      const repos = { link: { find: jest.fn().mockResolvedValue([]) }, bk: { find: jest.fn() } };
      const svc = await build(repos);
      const result = await svc.getConfirmedForCriterion('c1');
      expect(result).toEqual([]);
      expect(repos.bk.find).not.toHaveBeenCalled();
    });

    it('devuelve los saberes confirmados mapeados a {id,code,title}', async () => {
      const repos = {
        link: { find: jest.fn().mockResolvedValue([{ basicKnowledgeId: 'k1' }, { basicKnowledgeId: 'k2' }]) },
        bk: { find: jest.fn().mockResolvedValue([
          { id: 'k1', code: 'A.1', title: 'Saber uno' },
          { id: 'k2', code: 'A.2', title: 'Saber dos' },
        ]) },
      };
      const svc = await build(repos);
      const result = await svc.getConfirmedForCriterion('c1');
      expect(result).toEqual([
        { id: 'k1', code: 'A.1', title: 'Saber uno' },
        { id: 'k2', code: 'A.2', title: 'Saber dos' },
      ]);
    });
  });

  describe('replaceLinks', () => {
    it('borra los enlaces que ya no están en la lista nueva', async () => {
      const remove = jest.fn();
      const repos = {
        link: {
          find: jest.fn().mockResolvedValue([
            { id: 'l1', basicKnowledgeId: 'k1', status: RubricCriterionKnowledgeStatus.CONFIRMED, source: RubricCriterionKnowledgeSource.MANUAL },
          ]),
          delete: remove,
          create: (x: any) => x,
          save: jest.fn(),
        },
        bk: {},
      };
      const svc = await build(repos);
      await svc.replaceLinks('c1', [], 'user1');
      expect(remove).toHaveBeenCalledWith({ id: expect.anything() });
    });

    it('crea enlaces nuevos como CONFIRMED/MANUAL', async () => {
      const save = jest.fn();
      const repos = {
        link: { find: jest.fn().mockResolvedValue([]), delete: jest.fn(), create: (x: any) => x, save },
        bk: {},
      };
      const svc = await build(repos);
      await svc.replaceLinks('c1', ['k1'], 'user1');
      expect(save).toHaveBeenCalledWith(expect.objectContaining({
        rubricCriterionId: 'c1', basicKnowledgeId: 'k1',
        status: RubricCriterionKnowledgeStatus.CONFIRMED,
        source: RubricCriterionKnowledgeSource.MANUAL,
        createdBy: 'user1',
      }));
    });

    it('no vuelve a guardar un enlace que ya estaba CONFIRMED/MANUAL', async () => {
      const save = jest.fn();
      const repos = {
        link: {
          find: jest.fn().mockResolvedValue([
            { id: 'l1', basicKnowledgeId: 'k1', status: RubricCriterionKnowledgeStatus.CONFIRMED, source: RubricCriterionKnowledgeSource.MANUAL },
          ]),
          delete: jest.fn(), create: (x: any) => x, save,
        },
        bk: {},
      };
      const svc = await build(repos);
      await svc.replaceLinks('c1', ['k1'], 'user1');
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('suggestForCriterion', () => {
    it('devuelve [] si no hay saberes candidatos para la asignatura', async () => {
      const repos = { link: {}, bk: { find: jest.fn().mockResolvedValue([]) } };
      const svc = await build(repos);
      const result = await svc.suggestForCriterion('sub-1', 'una descripción');
      expect(result).toEqual({ suggestions: [] });
    });

    it('devuelve [] si no hay descripción, sin llamar a la IA', async () => {
      const suggestSaberesForText = jest.fn();
      const repos = { link: {}, bk: { find: jest.fn().mockResolvedValue([{ id: 'k1' }]) }, ai: { suggestSaberesForText } };
      const svc = await build(repos);
      const result = await svc.suggestForCriterion('sub-1', undefined);
      expect(result).toEqual({ suggestions: [] });
      expect(suggestSaberesForText).not.toHaveBeenCalled();
    });

    it('llama a la IA con los candidatos de la asignatura y enriquece las coincidencias', async () => {
      const suggestSaberesForText = jest.fn().mockResolvedValue([{ basicKnowledgeId: 'k1', confidence: 0.8 }]);
      const repos = {
        link: {},
        bk: { find: jest.fn().mockResolvedValue([{ id: 'k1', code: 'A.1', title: 'Saber uno' }]) },
        ai: { suggestSaberesForText },
      };
      const svc = await build(repos);
      const result = await svc.suggestForCriterion('sub-1', 'texto del criterio');
      expect(suggestSaberesForText).toHaveBeenCalledWith('texto del criterio', [{ id: 'k1', code: 'A.1', title: 'Saber uno' }]);
      expect(result).toEqual({ suggestions: [{ basicKnowledgeId: 'k1', code: 'A.1', name: 'Saber uno', confidence: 0.8 }] });
    });
  });

  describe('listBasicKnowledgeForSubject', () => {
    it('devuelve los saberes de la asignatura mapeados a {id,code,title}', async () => {
      const repos = { link: {}, bk: { find: jest.fn().mockResolvedValue([{ id: 'k1', code: 'A.1', title: 'Saber uno' }]) } };
      const svc = await build(repos);
      const result = await svc.listBasicKnowledgeForSubject('sub-1');
      expect(result).toEqual([{ id: 'k1', code: 'A.1', title: 'Saber uno', description: '' }]);
    });
  });
});
