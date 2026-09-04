# Enlazar criterios de rúbrica con saberes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a teacher tag which basic-knowledge items ("saberes") each rubric criterion (row) covers, manually or via AI suggestion, so a future auto-evaluation engine (Sub-proyecto 2, separate plan) can derive a per-saber achievement level from that criterion's own score when a rubric is graded.

**Architecture:** New backend module `rubric-criterion-knowledge` mirrors the existing LOMLOE-criterion↔saberes link (`criterion-knowledge` module) but for `RubricCriterion` instead of `EvaluationCriterion`, reusing the existing `AiSuggestionService` for the AI-suggest step. New frontend component `RubricCriterionSaberTaggingPanel.tsx` (manual multi-select + "Sugerir con IA" button, same visual pattern as the existing `SaberTaggingPanel.tsx`) is mounted from a new "Saberes" button per criterion row in `RubricEditor.tsx`.

**Tech Stack:** NestJS + TypeORM + PostgreSQL (raw idempotent SQL migration, no `migration:run`), Jest; React 18 + TypeScript, Ant Design, Vitest + Testing Library.

## Global Constraints

- Zero changes to the existing `criterion-knowledge` module (LOMLOE↔saberes) — this plan only ADDS a new, separate module.
- The subject picker in the tagging panel is ALWAYS shown (pre-filled with the rubric's own subject if it has one, editable regardless) — a rubric can be a template with no fixed subject, but saberes always belong to one.
- AI suggestion is included from the start (not deferred), reusing `AiSuggestionService.suggestSaberesForText` unchanged.
- The "Saberes" button on a criterion row is visible ONLY when editing an already-saved rubric, and ONLY for criteria that existed before this edit session started (`index < editingRubric.criteria.length`) — `RubricEditor.tsx`'s local `criteria` state never carries a real database `id`, even when editing, so only positions that map back to `editingRubric.criteria[index].id` have a real criterion to tag. Full rationale: `docs/superpowers/specs/2026-07-08-rubrica-criterio-saberes-design.md`.
- Out of scope: the auto-evaluation engine itself (Sub-proyecto 2, separate plan/spec).

---

### Task 1: Migración + Entidad

**Files:**
- Create: `backend/src/database/migrations-sql/2026-07-08-rubric-criterion-basic-knowledge.sql`
- Create: `backend/src/modules/rubric-criterion-knowledge/entities/rubric-criterion-basic-knowledge.entity.ts`

**Interfaces:**
- Produces: `RubricCriterionBasicKnowledge` entity, `RubricCriterionKnowledgeStatus` enum (`SUGGESTED`/`CONFIRMED`/`REJECTED`), `RubricCriterionKnowledgeSource` enum (`AI`/`MANUAL`) — consumed by Task 2's service.

- [ ] **Step 1: Write the migration SQL**

```sql
CREATE TABLE IF NOT EXISTS rubric_criterion_basic_knowledge (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "rubricCriterionId" uuid NOT NULL REFERENCES rubric_criteria(id) ON DELETE CASCADE,
  "basicKnowledgeId" uuid NOT NULL REFERENCES basic_knowledge(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'suggested',
  source varchar(16) NOT NULL DEFAULT 'ai',
  confidence numeric(4,3),
  "createdBy" uuid,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_rcbk_criterion_saber"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId", "basicKnowledgeId");
CREATE INDEX IF NOT EXISTS "IDX_rcbk_criterion"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId");

INSERT INTO migrations (timestamp, name)
SELECT 1752000000000, 'CreateRubricCriterionBasicKnowledge1752000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'CreateRubricCriterionBasicKnowledge1752000000000');
```

Save this to `backend/src/database/migrations-sql/2026-07-08-rubric-criterion-basic-knowledge.sql`.

- [ ] **Step 2: Apply the migration to the production database**

Per `CLAUDE.md`: this repo maintains schema via idempotent raw SQL, never `npm run migration:run`. Apply directly:

```bash
docker exec -i mw-panel-db-prod psql -U mwpanel -d mwpanel < /opt/mw-panel/backend/src/database/migrations-sql/2026-07-08-rubric-criterion-basic-knowledge.sql
```

Expected: `CREATE TABLE`, `CREATE INDEX`, `CREATE INDEX`, and either `INSERT 0 1` (first run) or `INSERT 0 0` (already applied) with no errors.

- [ ] **Step 3: Verify the table exists**

```bash
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "\d rubric_criterion_basic_knowledge"
```

Expected: shows the 9 columns and both indexes/constraints.

- [ ] **Step 4: Write the entity**

```typescript
// backend/src/modules/rubric-criterion-knowledge/entities/rubric-criterion-basic-knowledge.entity.ts
import {
  Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Unique, Index,
} from 'typeorm';
import { RubricCriterion } from '../../activities/entities/rubric-criterion.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';

export enum RubricCriterionKnowledgeStatus {
  SUGGESTED = 'suggested',
  CONFIRMED = 'confirmed',
  REJECTED = 'rejected',
}

export enum RubricCriterionKnowledgeSource {
  AI = 'ai',
  MANUAL = 'manual',
}

@Entity('rubric_criterion_basic_knowledge')
@Unique('UQ_rcbk_criterion_saber', ['rubricCriterionId', 'basicKnowledgeId'])
@Index('IDX_rcbk_criterion', ['rubricCriterionId'])
export class RubricCriterionBasicKnowledge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  rubricCriterionId: string;

  @ManyToOne(() => RubricCriterion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rubricCriterionId' })
  rubricCriterion: RubricCriterion;

  @Column('uuid')
  basicKnowledgeId: string;

  @ManyToOne(() => BasicKnowledge, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'basicKnowledgeId' })
  basicKnowledge: BasicKnowledge;

  @Column({ type: 'varchar', length: 16, default: RubricCriterionKnowledgeStatus.SUGGESTED })
  status: RubricCriterionKnowledgeStatus;

  @Column({ type: 'varchar', length: 16, default: RubricCriterionKnowledgeSource.AI })
  source: RubricCriterionKnowledgeSource;

  @Column({ type: 'decimal', precision: 4, scale: 3, nullable: true })
  confidence: number | null;

  @Column('uuid', { nullable: true })
  createdBy: string | null;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
```

- [ ] **Step 5: Verify it compiles**

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit 2>&1 | grep rubric-criterion-basic-knowledge`
Expected: no output (no errors in this new file).

- [ ] **Step 6: Commit**

```bash
git add backend/src/database/migrations-sql/2026-07-08-rubric-criterion-basic-knowledge.sql backend/src/modules/rubric-criterion-knowledge/entities/rubric-criterion-basic-knowledge.entity.ts
git commit -m "feat(rubricas): tabla y entidad de enlace criterio-de-rubrica con saberes"
```

---

### Task 2: DTOs + Servicio

**Files:**
- Create: `backend/src/modules/rubric-criterion-knowledge/dto/rubric-criterion-knowledge.dto.ts`
- Create: `backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts`
- Test: `backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-criterion-knowledge.service.spec.ts`

**Interfaces:**
- Consumes: `RubricCriterionBasicKnowledge`, `RubricCriterionKnowledgeStatus`, `RubricCriterionKnowledgeSource` (Task 1); `BasicKnowledge` entity (`backend/src/modules/competencies/entities/basic-knowledge.entity.ts`, fields `id, code, title, subjectId`); `AiSuggestionService.suggestSaberesForText(text: string, candidates: BasicKnowledge[]): Promise<{basicKnowledgeId: string; confidence: number}[]>` (`backend/src/modules/criterion-knowledge/services/ai-suggestion.service.ts`, already exists, unchanged).
- Produces: `RubricCriterionKnowledgeService` with methods `getConfirmedForCriterion(rubricCriterionId: string): Promise<{id,code,title}[]>`, `replaceLinks(rubricCriterionId: string, basicKnowledgeIds: string[], userId: string): Promise<void>`, `suggestForCriterion(subjectId: string, description: string | undefined): Promise<{suggestions: {basicKnowledgeId, code?, name, confidence}[]}>`, `listBasicKnowledgeForSubject(subjectId: string): Promise<{id,code,title}[]>` — consumed by Task 3's controller.

- [ ] **Step 1: Write the DTOs**

```typescript
// backend/src/modules/rubric-criterion-knowledge/dto/rubric-criterion-knowledge.dto.ts
import { IsArray, IsString, IsOptional, ArrayUnique } from 'class-validator';

export class ReplaceRubricCriterionLinksDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  basicKnowledgeIds: string[];
}

export class SuggestRubricCriterionKnowledgeDto {
  @IsString()
  subjectId: string;

  @IsOptional()
  @IsString()
  description?: string;
}
```

- [ ] **Step 2: Write the failing tests**

```typescript
// backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-criterion-knowledge.service.spec.ts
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
    }).compile();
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
      expect(result).toEqual([{ id: 'k1', code: 'A.1', title: 'Saber uno' }]);
    });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd /opt/mw-panel/backend && npx jest rubric-criterion-knowledge.service.spec.ts`
Expected: FAIL — `RubricCriterionKnowledgeService` does not exist yet.

- [ ] **Step 4: Write the service**

```typescript
// backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  RubricCriterionBasicKnowledge, RubricCriterionKnowledgeStatus, RubricCriterionKnowledgeSource,
} from '../entities/rubric-criterion-basic-knowledge.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';
import { AiSuggestionService } from '../../criterion-knowledge/services/ai-suggestion.service';

@Injectable()
export class RubricCriterionKnowledgeService {
  constructor(
    @InjectRepository(RubricCriterionBasicKnowledge) private readonly linkRepo: Repository<RubricCriterionBasicKnowledge>,
    @InjectRepository(BasicKnowledge) private readonly bkRepo: Repository<BasicKnowledge>,
    private readonly ai: AiSuggestionService,
  ) {}

  async getConfirmedForCriterion(rubricCriterionId: string): Promise<{ id: string; code: string; title: string }[]> {
    const links = await this.linkRepo.find({ where: { rubricCriterionId, status: RubricCriterionKnowledgeStatus.CONFIRMED } });
    if (links.length === 0) return [];
    const saberIds = links.map((l) => l.basicKnowledgeId);
    const saberes = await this.bkRepo.find({ where: { id: In(saberIds) } });
    return saberes.map((s) => ({ id: s.id, code: s.code, title: s.title }));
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
    subjectId: string, description: string | undefined,
  ): Promise<{ suggestions: { basicKnowledgeId: string; code?: string; name: string; confidence: number }[] }> {
    const candidates = await this.bkRepo.find({ where: { subjectId } });
    if (candidates.length === 0 || !description) return { suggestions: [] };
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

  async listBasicKnowledgeForSubject(subjectId: string): Promise<{ id: string; code: string; title: string }[]> {
    const saberes = await this.bkRepo.find({ where: { subjectId }, order: { order: 'ASC' } });
    return saberes.map((s) => ({ id: s.id, code: s.code, title: s.title }));
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd /opt/mw-panel/backend && npx jest rubric-criterion-knowledge.service.spec.ts`
Expected: PASS (9/9 tests)

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/rubric-criterion-knowledge/dto/rubric-criterion-knowledge.dto.ts backend/src/modules/rubric-criterion-knowledge/services/rubric-criterion-knowledge.service.ts backend/src/modules/rubric-criterion-knowledge/services/__tests__/rubric-criterion-knowledge.service.spec.ts
git commit -m "feat(rubricas): servicio de enlace criterio-de-rubrica con saberes"
```

---

### Task 3: Controlador + Módulo + wiring en app.module.ts

**Files:**
- Create: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts`
- Create: `backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module.ts`
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Consumes: `RubricCriterionKnowledgeService` (Task 2); `JwtAuthGuard`/`RolesGuard`/`Roles`/`UserRole` (existing, used identically across the codebase, e.g. `backend/src/modules/criterion-knowledge/criterion-knowledge.controller.ts`); `CriterionKnowledgeModule` (existing, exports `AiSuggestionService` — `backend/src/modules/criterion-knowledge/criterion-knowledge.module.ts`).
- Produces: 4 HTTP endpoints under `/rubric-criterion-knowledge` — consumed by Task 5's frontend component.

- [ ] **Step 1: Write the controller**

```typescript
// backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts
import { Controller, Get, Patch, Post, Param, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { RubricCriterionKnowledgeService } from './services/rubric-criterion-knowledge.service';
import { ReplaceRubricCriterionLinksDto, SuggestRubricCriterionKnowledgeDto } from './dto/rubric-criterion-knowledge.dto';

@ApiTags('Rúbrica: criterios↔saberes')
@Controller('rubric-criterion-knowledge')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RubricCriterionKnowledgeController {
  constructor(private readonly service: RubricCriterionKnowledgeService) {}

  @Get('subjects/:subjectId/basic-knowledge')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  listBySubject(@Param('subjectId') subjectId: string) {
    return this.service.listBasicKnowledgeForSubject(subjectId);
  }

  @Get(':criterionId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  getForCriterion(@Param('criterionId') criterionId: string) {
    return this.service.getConfirmedForCriterion(criterionId);
  }

  @Patch(':criterionId')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  replaceLinks(@Param('criterionId') criterionId: string, @Body() dto: ReplaceRubricCriterionLinksDto, @Request() req) {
    return this.service.replaceLinks(criterionId, dto.basicKnowledgeIds, req.user.id);
  }

  @Post(':criterionId/suggest')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  suggest(@Param('criterionId') criterionId: string, @Body() dto: SuggestRubricCriterionKnowledgeDto) {
    return this.service.suggestForCriterion(dto.subjectId, dto.description);
  }
}
```

Note: `listBySubject` (literal `subjects/:subjectId/...` prefix) is declared BEFORE `getForCriterion` (bare `:criterionId`) — same defensive ordering convention already used in `criterion-knowledge.controller.ts` (specific literal routes before generic single-param routes), even though these two don't actually collide (different segment counts).

- [ ] **Step 2: Write the module**

```typescript
// backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RubricCriterionBasicKnowledge } from './entities/rubric-criterion-basic-knowledge.entity';
import { RubricCriterion } from '../activities/entities/rubric-criterion.entity';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { RubricCriterionKnowledgeService } from './services/rubric-criterion-knowledge.service';
import { RubricCriterionKnowledgeController } from './rubric-criterion-knowledge.controller';
import { CriterionKnowledgeModule } from '../criterion-knowledge/criterion-knowledge.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([RubricCriterionBasicKnowledge, RubricCriterion, BasicKnowledge]),
    CriterionKnowledgeModule,
  ],
  providers: [RubricCriterionKnowledgeService],
  controllers: [RubricCriterionKnowledgeController],
  exports: [RubricCriterionKnowledgeService],
})
export class RubricCriterionKnowledgeModule {}
```

- [ ] **Step 3: Wire into app.module.ts**

In `backend/src/app.module.ts`, find this existing import line (already present, right before the `imports:` array entry for `CriterionKnowledgeModule`):

```typescript
import { CriterionKnowledgeModule } from './modules/criterion-knowledge/criterion-knowledge.module';
```

Add a new import directly below it:

```typescript
import { CriterionKnowledgeModule } from './modules/criterion-knowledge/criterion-knowledge.module';
import { RubricCriterionKnowledgeModule } from './modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module';
```

Then find this existing line inside the `imports: [...]` array:

```typescript
    CriterionKnowledgeModule,
```

Add a new line directly below it:

```typescript
    CriterionKnowledgeModule,
    RubricCriterionKnowledgeModule,
```

- [ ] **Step 4: Verify it compiles**

Run: `cd /opt/mw-panel/backend && npx tsc --noEmit 2>&1 | grep -E "rubric-criterion-knowledge|app\.module"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.controller.ts backend/src/modules/rubric-criterion-knowledge/rubric-criterion-knowledge.module.ts backend/src/app.module.ts
git commit -m "feat(rubricas): controlador y módulo de enlace criterio-de-rubrica con saberes"
```

---

### Task 4: Deploy backend + verificación

**Files:** ninguno (tarea de despliegue).

**Interfaces:** N/A.

- [ ] **Step 1: Suite completa del módulo nuevo**

Run: `cd /opt/mw-panel/backend && npx jest rubric-criterion-knowledge`
Expected: PASS (9/9 tests de Task 2; ningún test de controlador en este plan, mismo patrón que `criterion-knowledge.controller.ts`, que tampoco tiene test dedicado).

- [ ] **Step 2: Rebuild + deploy backend**

```bash
/opt/mw-panel/ultra-fast-rebuild.sh
```

- [ ] **Step 3: Verificar que el build NO está obsoleto (⚠️ crítico — puede reportar éxito con build fallado)**

```bash
docker exec mw-panel-backend-prod ls /app/dist/modules/rubric-criterion-knowledge/
docker logs mw-panel-backend-prod --tail 100 | grep -i "rubric-criterion-knowledge\|Mapped"
```

Expected: los ficheros compilados existen (`.entity.js`, `.service.js`, `.controller.js`, `.module.js`), y los logs muestran las 4 rutas mapeadas (`GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge`, `GET /rubric-criterion-knowledge/:criterionId`, `PATCH /rubric-criterion-knowledge/:criterionId`, `POST /rubric-criterion-knowledge/:criterionId/suggest`).

- [ ] **Step 4: Health check**

```bash
curl -s https://plataforma.mundoworld.school/api/health/status
```

Expected: `{"status":"OK", ...}`.

- [ ] **Step 5: Diff de no-regresión de `centralized_grades`**

Este plan no toca ningún flujo de cálculo de notas — no aplica diff de no-regresión (mismo razonamiento que otros sub-proyectos de esta sesión sin cambios de cálculo).

- [ ] **Step 6: Actualizar ledger**

Añadir a `/opt/.superpowers/sdd/progress.md`:
```
## Enlazar criterios de rúbrica con saberes (2026-07-08)
Task 1-4: complete. Backend desplegado y verificado, health OK.
```

---

### Task 5: `RubricCriterionSaberTaggingPanel.tsx`

**Files:**
- Create: `frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx`
- Test: `frontend/src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx`

**Interfaces:**
- Consumes: `GET /subjects` (existing, returns `{id, name, code}[]`); `GET /rubric-criterion-knowledge/:criterionId` (Task 3, returns `{id,code,title}[]`); `GET /rubric-criterion-knowledge/subjects/:subjectId/basic-knowledge` (Task 3, same shape); `PATCH /rubric-criterion-knowledge/:criterionId` (Task 3, body `{basicKnowledgeIds: string[]}`); `POST /rubric-criterion-knowledge/:criterionId/suggest` (Task 3, body `{subjectId, description?}`, returns `{suggestions: {basicKnowledgeId,code?,name,confidence}[]}`).
- Produces:
  ```typescript
  export interface RubricCriterionSaberTaggingPanelProps {
    rubricCriterionId: string;
    defaultSubjectId?: string;
    criterionDescription?: string;
    onSaved?: () => void;
  }
  export default function RubricCriterionSaberTaggingPanel(props: RubricCriterionSaberTaggingPanelProps): JSX.Element
  ```
  Used by Task 6 (`RubricEditor.tsx`).

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RubricCriterionSaberTaggingPanel from '../RubricCriterionSaberTaggingPanel';

vi.mock('@services/apiClient', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const SUBJECTS = { data: [{ id: 'sub-1', name: 'Matemáticas', code: 'MAT' }, { id: 'sub-2', name: 'Lengua', code: 'LEN' }] };
const LINKED = { data: [] };
const SABERES_SUB1 = { data: [{ id: 'k1', code: 'A.1', title: 'Operaciones básicas' }] };

describe('RubricCriterionSaberTaggingPanel', () => {
  beforeEach(async () => {
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.get.mockReset();
    apiClient.patch.mockReset();
    apiClient.post.mockReset();
    apiClient.get.mockImplementation((url: string) => {
      if (url === '/subjects') return Promise.resolve(SUBJECTS);
      if (url === '/rubric-criterion-knowledge/crit-1') return Promise.resolve(LINKED);
      if (url === '/rubric-criterion-knowledge/subjects/sub-1/basic-knowledge') return Promise.resolve(SABERES_SUB1);
      return Promise.resolve({ data: [] });
    });
  });

  it('con defaultSubjectId, precarga la asignatura y sus saberes candidatos', async () => {
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" />);
    await screen.findByText('Guardar saberes');
    await waitFor(() => expect(screen.getByText('A.1 · Operaciones básicas')).toBeInTheDocument());
  });

  it('sin defaultSubjectId, el selector de saberes está deshabilitado hasta elegir asignatura', async () => {
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" />);
    await screen.findByText('Guardar saberes');
    expect(screen.getByText('Elige antes una asignatura')).toBeInTheDocument();
  });

  it('guardar llama a PATCH con los saberes seleccionados', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.patch.mockResolvedValue({ data: {} });
    const onSaved = vi.fn();
    render(<RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" onSaved={onSaved} />);
    await screen.findByText('Guardar saberes');
    await user.click(screen.getByRole('button', { name: /Guardar saberes/i }));
    await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith('/rubric-criterion-knowledge/crit-1', { basicKnowledgeIds: [] }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('sugerir con IA manda subjectId y la descripción del criterio', async () => {
    const user = userEvent.setup();
    const apiClient = (await import('@services/apiClient')).default as any;
    apiClient.post.mockResolvedValue({ data: { suggestions: [] } });
    render(
      <RubricCriterionSaberTaggingPanel rubricCriterionId="crit-1" defaultSubjectId="sub-1" criterionDescription="Evalúa la ortografía" />,
    );
    await screen.findByText('Guardar saberes');
    await user.click(screen.getByRole('button', { name: /Sugerir con IA/i }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/rubric-criterion-knowledge/crit-1/suggest', {
      subjectId: 'sub-1', description: 'Evalúa la ortografía',
    }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx`
Expected: FAIL with "Cannot find module '../RubricCriterionSaberTaggingPanel'"

- [ ] **Step 3: Write minimal implementation**

```tsx
// frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx
import React, { useEffect, useState } from 'react';
import { Select, Space, Spin, Button, message, Checkbox, Tag, Typography, Empty } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';

interface SubjectLite { id: string; name: string; code: string; }
interface SaberLite { id: string; code: string; title: string; }
interface AiSuggestion { basicKnowledgeId: string; code?: string; name: string; confidence: number; }

export interface RubricCriterionSaberTaggingPanelProps {
  rubricCriterionId: string;
  defaultSubjectId?: string;
  criterionDescription?: string;
  onSaved?: () => void;
}

const RubricCriterionSaberTaggingPanel: React.FC<RubricCriterionSaberTaggingPanelProps> = ({
  rubricCriterionId, defaultSubjectId, criterionDescription, onSaved,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subjects, setSubjects] = useState<SubjectLite[]>([]);
  const [subjectId, setSubjectId] = useState<string | undefined>(defaultSubjectId);
  const [saberes, setSaberes] = useState<SaberLite[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiRan, setAiRan] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[]>([]);
  const [aiChecked, setAiChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiClient.get('/subjects'),
      apiClient.get(`/rubric-criterion-knowledge/${rubricCriterionId}`),
    ])
      .then(([subjectsRes, linkedRes]) => {
        setSubjects(subjectsRes.data || []);
        setSelectedIds((linkedRes.data || []).map((s: SaberLite) => s.id));
      })
      .catch(() => message.error('No se pudieron cargar los datos'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rubricCriterionId]);

  useEffect(() => {
    if (!subjectId) { setSaberes([]); return; }
    apiClient.get(`/rubric-criterion-knowledge/subjects/${subjectId}/basic-knowledge`)
      .then((r) => setSaberes(r.data || []))
      .catch(() => setSaberes([]));
  }, [subjectId]);

  const runAiAnalyze = async () => {
    if (!subjectId) { message.warning('Selecciona primero la asignatura'); return; }
    if (!criterionDescription) { message.warning('Este criterio no tiene descripción para analizar'); return; }
    setAiLoading(true);
    setAiRan(true);
    try {
      const r = await apiClient.post(`/rubric-criterion-knowledge/${rubricCriterionId}/suggest`, {
        subjectId, description: criterionDescription,
      });
      const sugg: AiSuggestion[] = r.data.suggestions || [];
      setAiSuggestions(sugg);
      setAiChecked(Object.fromEntries(sugg.map((s) => [s.basicKnowledgeId, s.confidence >= 0.4])));
    } catch (e) {
      console.error('runAiAnalyze failed', e);
      message.error('No se pudo analizar con IA');
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiTagging = () => {
    const ids = new Set<string>(selectedIds);
    aiSuggestions.filter((s) => aiChecked[s.basicKnowledgeId]).forEach((s) => ids.add(s.basicKnowledgeId));
    setSelectedIds(Array.from(ids));
    message.success('Saberes precargados desde la IA — revísalos abajo');
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiClient.patch(`/rubric-criterion-knowledge/${rubricCriterionId}`, { basicKnowledgeIds: selectedIds });
      message.success('Saberes guardados');
      onSaved?.();
    } catch {
      message.error('No se pudieron guardar los saberes');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin />;

  return (
    <div>
      <Select
        value={subjectId}
        onChange={setSubjectId}
        placeholder="Selecciona asignatura"
        style={{ width: '100%', marginBottom: 12 }}
        options={subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
      />

      <div style={{ marginBottom: 12, padding: 12, background: '#fafafa', borderRadius: 8 }}>
        <Space style={{ marginBottom: 8 }}>
          <RobotOutlined />
          <Typography.Text strong>Asistente IA de saberes</Typography.Text>
          <Button size="small" loading={aiLoading} disabled={!subjectId} onClick={runAiAnalyze}>Sugerir con IA</Button>
        </Space>
        {aiRan && !aiLoading && aiSuggestions.length === 0 && (
          <Empty description="La IA no encontró saberes relacionados; puedes etiquetar manualmente" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
        {aiSuggestions.length > 0 && (
          <div>
            {aiSuggestions.map((s) => (
              <div key={s.basicKnowledgeId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Checkbox
                  checked={!!aiChecked[s.basicKnowledgeId]}
                  onChange={(e) => setAiChecked((m) => ({ ...m, [s.basicKnowledgeId]: e.target.checked }))}
                />
                <Typography.Text>{s.code ? `${s.code} · ` : ''}{s.name}</Typography.Text>
                <Tag color={s.confidence >= 0.6 ? 'green' : s.confidence >= 0.4 ? 'gold' : 'default'}>
                  {Math.round(s.confidence * 100)}%
                </Tag>
              </div>
            ))}
            <Button size="small" type="primary" ghost onClick={applyAiTagging} style={{ marginTop: 6 }}>
              Confirmar y precargar saberes
            </Button>
          </div>
        )}
      </div>

      <Select
        mode="multiple"
        allowClear
        style={{ width: '100%' }}
        placeholder={subjectId ? 'Selecciona los saberes que cubre este criterio' : 'Elige antes una asignatura'}
        disabled={!subjectId}
        optionFilterProp="label"
        value={selectedIds}
        onChange={setSelectedIds}
        options={saberes.map((s) => ({ label: `${s.code} · ${s.title}`, value: s.id }))}
      />
      <Space style={{ marginTop: 8 }}>
        <Button size="small" type="primary" loading={saving} onClick={save}>Guardar saberes</Button>
      </Space>
    </div>
  );
};

export default RubricCriterionSaberTaggingPanel;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx`
Expected: PASS (4/4 tests)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/rubrics/RubricCriterionSaberTaggingPanel.tsx frontend/src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx
git commit -m "feat(rubricas): RubricCriterionSaberTaggingPanel con asistente de IA"
```

---

### Task 6: `RubricEditor.tsx` — botón "Saberes" por criterio

**Files:**
- Modify: `frontend/src/components/rubrics/RubricEditor.tsx`
- Modify: `frontend/src/pages/teacher/RubricsPage.tsx:77`
- Modify: `frontend/src/pages/teacher/RubricsPageWithFolders.tsx:120`
- Test: `frontend/src/components/rubrics/__tests__/RubricEditor.test.tsx` (new — no test file exists for this component today)

**Interfaces:**
- Consumes: `RubricCriterionSaberTaggingPanel` (Task 5).
- Produces: no new exports — `RubricEditorProps.subjectAssignments`'s item type widens from `{id: string; subject: {name: string; code: string}}` to `{id: string; subject: {id: string; name: string; code: string}}` (purely additive — the real API response already includes `subject.id`, confirmed via `GET /activities/teacher/subject-assignments`, the same endpoint already used to populate this state in both caller pages; only the TypeScript type was narrower than the real payload).

- [ ] **Step 1: Write the failing test**

```typescript
// frontend/src/components/rubrics/__tests__/RubricEditor.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RubricEditor from '../RubricEditor';

vi.mock('@services/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() } }));
vi.mock('../../common/SessionExpiredModal', () => ({ showSessionExpiredModal: vi.fn() }));
vi.mock('../../../hooks/useRubrics', () => ({
  useRubrics: () => ({
    createRubric: vi.fn(), updateRubric: vi.fn(), generateColors: vi.fn(() => []), loading: false,
  }),
}));
vi.mock('antd', async (importOriginal) => {
  const mod = await importOriginal<typeof import('antd')>();
  return { ...mod, message: { loading: vi.fn(() => vi.fn()), success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } };
});

const EXISTING_RUBRIC = {
  id: 'rub-1', name: 'Rúbrica de redacción', description: 'desc', status: 'active' as const,
  isTemplate: false, isActive: true, isVisibleToFamilies: false, criteriaCount: 2, levelsCount: 3, maxScore: 10,
  teacherId: 't1', subjectAssignmentId: 'sa-1',
  criteria: [
    { id: 'crit-1', name: 'Ortografía', description: 'd1', order: 1, weight: 0.5, isActive: true },
    { id: 'crit-2', name: 'Argumentación', description: 'd2', order: 2, weight: 0.5, isActive: true },
  ],
  levels: [
    { id: 'lvl-1', name: 'Bajo', order: 1, scoreValue: 0, color: '#f00', isActive: true },
    { id: 'lvl-2', name: 'Medio', order: 2, scoreValue: 5, color: '#ff0', isActive: true },
    { id: 'lvl-3', name: 'Alto', order: 3, scoreValue: 10, color: '#0f0', isActive: true },
  ],
};

const SUBJECT_ASSIGNMENTS = [{ id: 'sa-1', subject: { id: 'sub-1', name: 'Lengua', code: 'LEN' } }];

describe('RubricEditor — botón Saberes por criterio', () => {
  it('al editar una rúbrica ya guardada, cada criterio existente muestra el botón Saberes', () => {
    render(
      <RubricEditor
        visible
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        editingRubric={EXISTING_RUBRIC as any}
        subjectAssignments={SUBJECT_ASSIGNMENTS}
      />,
    );
    expect(screen.getAllByRole('button', { name: /Saberes/i })).toHaveLength(2);
  });

  it('al crear una rúbrica nueva (sin guardar), NO se muestra el botón Saberes', () => {
    render(
      <RubricEditor
        visible
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        editingRubric={null}
        subjectAssignments={SUBJECT_ASSIGNMENTS}
      />,
    );
    expect(screen.queryByRole('button', { name: /Saberes/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/rubrics/__tests__/RubricEditor.test.tsx`
Expected: FAIL — no button named "Saberes" exists yet in either case (first test fails on the assertion of length 2, second test trivially passes already since there's nothing to find — but the file overall should be run to confirm the first test's failure before implementing).

- [ ] **Step 3: Write minimal implementation**

In `frontend/src/pages/teacher/RubricsPage.tsx`, change line 77:

```typescript
  const [subjectAssignments, setSubjectAssignments] = useState<Array<{ id: string; subject: { name: string; code: string } }>>([]);
```

to:

```typescript
  const [subjectAssignments, setSubjectAssignments] = useState<Array<{ id: string; subject: { id: string; name: string; code: string } }>>([]);
```

In `frontend/src/pages/teacher/RubricsPageWithFolders.tsx`, change line 120 identically:

```typescript
  const [subjectAssignments, setSubjectAssignments] = useState<Array<{ id: string; subject: { name: string; code: string } }>>([]);
```

to:

```typescript
  const [subjectAssignments, setSubjectAssignments] = useState<Array<{ id: string; subject: { id: string; name: string; code: string } }>>([]);
```

In `frontend/src/components/rubrics/RubricEditor.tsx`:

Add the import (below the existing `RubricGrid` import, ~line 121):
```typescript
import RubricCriterionSaberTaggingPanel from './RubricCriterionSaberTaggingPanel';
```

Add `Modal` to the existing antd import block (it currently imports `Drawer, Form, Input, Switch, Select, InputNumber, Button, Space, Typography, Divider, Row, Col, Card, Tag, message, Tabs, Alert` — add `Modal` to that list).

Widen the props interface (~line 127-131):
```typescript
interface RubricEditorProps {
  visible: boolean;
  onCancel: () => void;
  onSuccess: (rubric: Rubric) => void;
  editingRubric?: Rubric | null;
  subjectAssignments?: Array<{ id: string; subject: { id: string; name: string; code: string } }>;
}
```

Add new state next to the other `useState` calls (~line 155):
```typescript
  const [saberCriterionIndex, setSaberCriterionIndex] = useState<number | null>(null);
```

In the criteria `.map()` block (~line 500-538), add a "Saberes" button — insert it as a new `Col` inside the existing `Row` (widen the row's columns to make room, or add it as a new line below; simplest: add it as its own `Row` inside the same `Card`, right after the existing `Row`):

```tsx
                {criteria.map((criterion, index) => (
                  <Card key={index} size="small" style={{ marginBottom: '8px' }}>
                    <Row gutter={[8, 8]} align="middle">
                      <Col xs={24} sm={8} md={8}>
                        <Input
                          value={criterion.name}
                          onChange={(e) => updateCriterion(index, { name: e.target.value })}
                          placeholder="Nombre del criterio"
                          size="small"
                        />
                      </Col>
                      <Col xs={24} sm={10} md={10}>
                        <Input
                          value={criterion.description}
                          onChange={(e) => updateCriterion(index, { description: e.target.value })}
                          placeholder="Descripción (opcional)"
                          size="small"
                        />
                      </Col>
                      <Col xs={12} sm={4} md={4}>
                        <InputNumber
                          value={Math.round(criterion.weight * 100)}
                          onChange={(value) => updateCriterion(index, { weight: (value || 0) / 100 })}
                          min={1}
                          max={100}
                          formatter={value => `${value}%`}
                          parser={(value) => parseInt(value!.replace('%', ''), 10)}
                          size="small"
                          style={{ width: '100%' }}
                        />
                      </Col>
                      <Col xs={12} sm={2} md={2}>
                        <Text type="secondary" style={{ fontSize: '12px' }}>
                          #{index + 1}
                        </Text>
                      </Col>
                    </Row>
                    {editingRubric && index < editingRubric.criteria.length && (
                      <Row style={{ marginTop: 8 }}>
                        <Col span={24}>
                          <Button size="small" onClick={() => setSaberCriterionIndex(index)}>
                            Saberes
                          </Button>
                        </Col>
                      </Row>
                    )}
                  </Card>
                ))}
```

`RubricEditor` has TWO separate `return` statements, not one shared wrapper: an early return for mobile (`if (isMobile) { return <Drawer>{formContent}</Drawer>; }`, lines 644-658) and a final return for desktop (`return <Modal ...>{formContent}</Modal>;`, lines 660-680). Add a `saberModal` variable computed once, above both returns (right after the `formFooter` declaration, before the `if (isMobile)` check at line 644):

```tsx
  const saberModal = (
    <Modal
      title="Saberes básicos del criterio"
      open={saberCriterionIndex !== null}
      onCancel={() => setSaberCriterionIndex(null)}
      footer={null}
      width={640}
      destroyOnClose
    >
      {saberCriterionIndex !== null && editingRubric && (
        <RubricCriterionSaberTaggingPanel
          rubricCriterionId={editingRubric.criteria[saberCriterionIndex].id}
          defaultSubjectId={subjectAssignments.find((a) => a.id === editingRubric.subjectAssignmentId)?.subject.id}
          criterionDescription={criteria[saberCriterionIndex]?.description}
          onSaved={() => setSaberCriterionIndex(null)}
        />
      )}
    </Modal>
  );
```

Then render `{saberModal}` as a sibling of `{formContent}` inside BOTH existing returns — wrap each in a fragment:

```tsx
  if (isMobile) {
    return (
      <>
        <Drawer
          title={editingRubric ? 'Editar Rúbrica' : 'Nueva Rúbrica'}
          open={visible}
          onClose={handleCancel}
          placement="bottom"
          height="90vh"
          styles={{ body: { padding: 12, paddingBottom: 80 } }}
          footer={formFooter}
        >
          {formContent}
        </Drawer>
        {saberModal}
      </>
    );
  }

  return (
    <>
      <Modal
        title={editingRubric ? 'Editar Rúbrica' : 'Nueva Rúbrica'}
        open={visible}
        onCancel={handleCancel}
        width={isTablet ? 800 : 1200}
        footer={[
          <Button key="cancel" onClick={handleCancel}>
            Cancelar
          </Button>,
          <Button key="preview" onClick={generatePreview}>
            Vista Previa
          </Button>,
          <Button key="save" type="primary" loading={loading} onClick={handleSave}>
            {editingRubric ? 'Actualizar' : 'Crear'} Rúbrica
          </Button>
        ]}
      >
        {formContent}
      </Modal>
      {saberModal}
    </>
  );
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/rubrics/__tests__/RubricEditor.test.tsx`
Expected: PASS (2/2 tests)

- [ ] **Step 5: Run the two type-widening call sites' own checks**

Run: `cd /opt/mw-panel/frontend && npx tsc --noEmit 2>&1 | grep -E "RubricsPage\.tsx|RubricsPageWithFolders\.tsx|RubricEditor\.tsx"`
Expected: no NEW errors (any pre-existing unrelated errors in these files are not this task's concern — confirm by checking the line numbers reported, if any, are not on lines this task touched).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/rubrics/RubricEditor.tsx frontend/src/components/rubrics/__tests__/RubricEditor.test.tsx frontend/src/pages/teacher/RubricsPage.tsx frontend/src/pages/teacher/RubricsPageWithFolders.tsx
git commit -m "feat(rubricas): botón Saberes por criterio en RubricEditor"
```

---

### Task 7: Deploy frontend + verificación final

**Files:** ninguno (tarea de despliegue).

**Interfaces:** N/A.

- [ ] **Step 1: Suite completa**

Run: `cd /opt/mw-panel/frontend && npx vitest run src/components/rubrics/__tests__/RubricCriterionSaberTaggingPanel.test.tsx src/components/rubrics/__tests__/RubricEditor.test.tsx`
Expected: todos PASS.

- [ ] **Step 2: TypeScript**

Run: `cd /opt/mw-panel/frontend && npx tsc --noEmit 2>&1 | grep -E "RubricCriterionSaberTaggingPanel|RubricEditor\.tsx|RubricsPage\.tsx|RubricsPageWithFolders\.tsx"`
Expected: sin errores nuevos (mismo criterio que en tareas anteriores de esta sesión: el proyecto tiene errores preexistentes en ficheros no relacionados).

- [ ] **Step 3: Build**

Run: `cd /opt/mw-panel/frontend && npm run build`
Expected: build correcto, `dist/` generado.

- [ ] **Step 4: Deploy**

```bash
sudo cp -r /opt/mw-panel/frontend/dist/* /opt/mw-panel/frontend-dist/
```

- [ ] **Step 5: Verificar**

```bash
curl -s https://plataforma.mundoworld.school/api/health/status
```
Expected: `{"status":"OK", ...}`.

Verificación manual en navegador (o nota explícita de que no se puede automatizar en este entorno): editar una rúbrica ya guardada, confirmar que aparece el botón "Saberes" en cada criterio existente, abrirlo, elegir una asignatura, ver los saberes candidatos, probar "Sugerir con IA", guardar, reabrir y confirmar que lo guardado se precarga.

- [ ] **Step 6: Actualizar ledger**

Añadir a `/opt/.superpowers/sdd/progress.md`:
```
## Enlazar criterios de rúbrica con saberes — COMPLETO (2026-07-08)
Task 1-7: complete. Deploy verificado, health OK. Continúa directamente con
el Sub-proyecto 2 (motor de auto-evaluación), sin pausa intermedia, según
pidió el usuario.
```
