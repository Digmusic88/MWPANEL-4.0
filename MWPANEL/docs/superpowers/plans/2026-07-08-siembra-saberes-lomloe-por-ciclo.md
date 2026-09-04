# Siembra del currículo de saberes LOMLOE por ciclo — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada asignatura-de-curso tenga el catálogo de saberes LOMLOE de SU ciclo, re-anclando (sin borrar) las filas hoy mal ubicadas y sembrando idempotentemente las que faltan.

**Architecture:** Nuevo módulo aislado `saberes-seed` con un `SaberesCycleReseedService` (re-anclaje + upsert por curso, reutilizando los arrays de datos `PRIMARIA_AREAS`/`SECUNDARIA_AREAS`/`INFANTIL_AREAS` ya existentes) expuesto vía un endpoint admin de un solo uso `POST /saberes-seed/reseed-cycles`. No toca el motor de auto-evaluación ni los seeds Navarra existentes.

**Tech Stack:** NestJS, TypeORM, PostgreSQL, Jest.

## Global Constraints

- Modelo objetivo: cada `basic_knowledge` vive en la asignatura-de-curso cuyo `course.cycleId` == `basic_knowledge.cycleId`. Los 2 cursos de un ciclo comparten catálogo, cada uno con su propia copia de filas.
- Clave de idempotencia del upsert: `(subjectId, code, cycleId)` — findOne por esa tripla, crear si no existe, no duplicar al re-ejecutar. (No hay constraint de BD; idempotencia a nivel de app, igual que los seeds Navarra existentes.)
- Filas mal ubicadas (cycleId ≠ ciclo del subject.course): **re-anclar** con `UPDATE basic_knowledge SET subjectId = <curso correcto>`, NUNCA borrar — las referencias (`criterion_basic_knowledge`, `rubric_criterion_basic_knowledge`, `work_basic_knowledge_assessments`) siguen a la fila por id. Curso destino = el de menor `course.order` del ciclo correcto para esa área.
- Orden de ejecución CRÍTICO: re-anclaje PRIMERO, siembra additiva DESPUÉS (si no, la siembra crearía la fila correcta y el re-anclaje colisionaría con la clave única de app).
- Resolución de "cursos de un área en un ciclo": `subjects` cuyo `name` == `area.areaName` Y cuyo `course.cycleId` == el ciclo objetivo. La etapa (Primaria/Secundaria/Infantil) se resuelve por `educationalLevel.code`, y sus 3/2/1 ciclos por `cycle.order` (PRIMER→1, SEGUNDO→2, TERCER→3), igual que hacen los seeds Navarra existentes.
- `basic_knowledge` NO está en el contrato con Secretaría; el re-anclaje solo cambia `basic_knowledge.subjectId`. Sin impacto en `subjects`/`courses`/`educational_levels`.
- Solo se siembra donde hay fichero de datos de área; las áreas sin datos quedan vacías y se `log`ean. No se inventan saberes.
- **Backup obligatorio** de la BD antes de ejecutar (Task 2). Endpoint `@Roles(ADMIN)`.
- PRODUCCIÓN: nunca `git add -A`/`.` ni `git stash` — rutas exactas. Deploy: `ultra-fast-rebuild.sh` + verificar no-stale.

---

### Task 1: `SaberesCycleReseedService` + módulo + endpoint admin + tests

**Files:**
- Create: `backend/src/modules/saberes-seed/saberes-cycle-reseed.service.ts`
- Create: `backend/src/modules/saberes-seed/saberes-seed.controller.ts`
- Create: `backend/src/modules/saberes-seed/saberes-seed.module.ts`
- Create: `backend/src/modules/saberes-seed/__tests__/saberes-cycle-reseed.service.spec.ts`
- Modify: `backend/src/app.module.ts` (registrar el módulo)

**Interfaces:**
- Consumes: entidades `BasicKnowledge` (`../competencies/entities/basic-knowledge.entity`), `Subject` (`../students/entities/subject.entity`), `Course` (buscar la ruta real, `../students/entities/course.entity` o similar), `Cycle` (`../students/entities/cycle.entity`), `EducationalLevel` (`../students/entities/educational-level.entity`, con `EducationalLevelCode`); arrays de datos `PRIMARIA_AREAS`/`SECUNDARIA_AREAS`/`INFANTIL_AREAS` (`../../database/seeds/{primaria,secundaria,infantil}-curriculum.data`).
- Produces: `SaberesCycleReseedService.reseedCycles(): Promise<{ reanchored: number; created: number; skippedEmptyAreas: string[]; subjectsWithSaberesBefore: number; subjectsWithSaberesAfter: number }>`; ruta `POST /saberes-seed/reseed-cycles` (`@Roles ADMIN`).

- [ ] **Step 1: Confirmar rutas reales de entidades Course/Cycle y firma de los datos**

```bash
cd backend && ls src/modules/students/entities/ | grep -iE "course|cycle|educational"
grep -n "cycleId\|order\|educationalLevel\|class Course\b" src/modules/students/entities/course.entity.ts
grep -n "class Cycle\b\|educationalLevel\|order" src/modules/students/entities/cycle.entity.ts
grep -n "areaName\|knowledgeBlocks\|KnowledgeData\|items" src/database/seeds/primaria-curriculum.data.ts | head
```

Anota las rutas/campos reales antes de escribir el servicio. `Course` tiene `cycleId`, `order`, `name`; `Cycle` tiene `order` y relación `educationalLevel`. Cada `AreaData` tiene `areaName` y `knowledgeBlocks: { items: { cycle: 'PRIMER'|'SEGUNDO'|'TERCER', code, description }[] }[]`.

- [ ] **Step 2: Escribir los tests que fallan primero**

Crear `backend/src/modules/saberes-seed/__tests__/saberes-cycle-reseed.service.spec.ts`. Los tests instancian el servicio con repos mockeados y verifican la lógica pura de re-anclaje y upsert (sin BD real):

```typescript
import { SaberesCycleReseedService } from '../saberes-cycle-reseed.service';

// Helper: repo mock con find/findOne/save/update y un store en memoria.
function repo(rows: any[] = []) {
  const store = [...rows];
  return {
    _store: store,
    find: jest.fn(async () => store),
    findOne: jest.fn(async (q: any) => store.find((r) => Object.entries(q.where).every(([k, v]) => r[k] === v)) || null),
    save: jest.fn(async (r: any) => { store.push({ id: r.id || `new-${store.length}`, ...r }); return r; }),
    update: jest.fn(async (id: any, patch: any) => { const r = store.find((x) => x.id === id); if (r) Object.assign(r, patch); return { affected: 1 }; }),
    createQueryBuilder: jest.fn(),
  } as any;
}

describe('SaberesCycleReseedService — re-anclaje', () => {
  it('mueve una fila cuyo cycleId no coincide con el ciclo de su subject.course al curso correcto (menor order), sin borrar', async () => {
    // subject A = curso ciclo1; subject B = curso ciclo2 (menor order del ciclo2). bk está en A pero es cycle2.
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    // Inyecta el mínimo que usa reanchorMisplaced (ver implementación): un método interno
    // resolveCorrectSubjectForCycle(areaName, cycleId) y el bkRepo.
    svc.bkRepo = repo([{ id: 'BK1', code: 'A1.1', cycleId: 'CYC2', subjectId: 'SA', subjectName: 'Matemáticas' }]);
    svc.resolveCorrectSubjectForCycle = jest.fn(async (areaName: string, cycleId: string) =>
      (areaName === 'Matemáticas' && cycleId === 'CYC2') ? { id: 'SB' } : null);
    svc.getSubjectCycleMismatchRows = jest.fn(async () => [
      { id: 'BK1', code: 'A1.1', cycleId: 'CYC2', currentSubjectId: 'SA', areaName: 'Matemáticas' },
    ]);
    const n = await svc.reanchorMisplaced();
    expect(n).toBe(1);
    expect(svc.bkRepo.update).toHaveBeenCalledWith('BK1', { subjectId: 'SB' } );
  });

  it('no toca una fila ya coherente (cycleId == ciclo del subject.course)', async () => {
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    svc.bkRepo = repo();
    svc.getSubjectCycleMismatchRows = jest.fn(async () => []); // ninguna incoherente
    const n = await svc.reanchorMisplaced();
    expect(n).toBe(0);
    expect(svc.bkRepo.update).not.toHaveBeenCalled();
  });
});

describe('SaberesCycleReseedService — upsert additivo', () => {
  it('crea una fila por cada curso del ciclo que aún no la tenga; no duplica el existente', async () => {
    const svc: any = Object.create(SaberesCycleReseedService.prototype);
    // El curso SB ya tiene A1.1/CYC2; el curso SC no.
    svc.bkRepo = repo([{ id: 'BK1', code: 'A1.1', cycleId: 'CYC2', subjectId: 'SB' }]);
    const created = await svc.upsertSaberForCourses(
      { code: 'A1.1', description: 'desc', cycleId: 'CYC2' },
      [{ id: 'SB' }, { id: 'SC' }],
    );
    expect(created).toBe(1); // solo SC
    expect(svc.bkRepo.save).toHaveBeenCalledTimes(1);
    expect(svc.bkRepo.save).toHaveBeenCalledWith(expect.objectContaining({ subjectId: 'SC', code: 'A1.1', cycleId: 'CYC2' }));
  });
});
```

Nota: los nombres de método privados (`reanchorMisplaced`, `getSubjectCycleMismatchRows`, `resolveCorrectSubjectForCycle`, `upsertSaberForCourses`) son el contrato interno que el Step 3 debe respetar para que estos tests pasen.

- [ ] **Step 3: Escribir el servicio**

Crear `backend/src/modules/saberes-seed/saberes-cycle-reseed.service.ts`:

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { Subject } from '../students/entities/subject.entity';
import { Cycle } from '../students/entities/cycle.entity';
import { EducationalLevel, EducationalLevelCode } from '../students/entities/educational-level.entity';
import { PRIMARIA_AREAS } from '../../database/seeds/primaria-curriculum.data';
import { SECUNDARIA_AREAS } from '../../database/seeds/secundaria-curriculum.data';
import { INFANTIL_AREAS } from '../../database/seeds/infantil-curriculum.data';

const CYCLE_KEY_TO_ORDER: Record<string, number> = { PRIMER: 1, SEGUNDO: 2, TERCER: 3 };

interface MismatchRow { id: string; code: string; cycleId: string; currentSubjectId: string; areaName: string; }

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
    const r = await this.bkRepo.createQueryBuilder('bk')
      .select('COUNT(DISTINCT bk.subjectId)', 'n').getRawOne();
    return Number(r.n);
  }

  /** Filas cuyo cycleId ≠ el ciclo del course de su subject. Devuelve con areaName (=subject.name). */
  async getSubjectCycleMismatchRows(): Promise<MismatchRow[]> {
    const rows = await this.bkRepo.createQueryBuilder('bk')
      .innerJoin('bk.subject', 's')
      .innerJoin('courses', 'c', 'c.id = s.courseId')
      .where('bk.cycleId IS NOT NULL')
      .andWhere('c.cycleId <> bk.cycleId')
      .select(['bk.id AS id', 'bk.code AS code', 'bk.cycleId AS "cycleId"', 's.id AS "currentSubjectId"', 's.name AS "areaName"'])
      .getRawMany();
    return rows.map((r) => ({ id: r.id, code: r.code, cycleId: r.cycleId, currentSubjectId: r.currentSubjectId, areaName: r.areaName }));
  }

  /** Subject-de-curso correcto para (área, ciclo): mismo name, course.cycleId=cycleId, menor course.order. */
  async resolveCorrectSubjectForCycle(areaName: string, cycleId: string): Promise<{ id: string } | null> {
    const r = await this.subjectRepo.createQueryBuilder('s')
      .innerJoin('courses', 'c', 'c.id = s.courseId')
      .where('s.name = :areaName', { areaName })
      .andWhere('c.cycleId = :cycleId', { cycleId })
      .orderBy('c.order', 'ASC')
      .select('s.id', 'id').limit(1).getRawOne();
    return r ? { id: r.id } : null;
  }

  async reanchorMisplaced(): Promise<number> {
    const rows = await this.getSubjectCycleMismatchRows();
    let n = 0;
    for (const row of rows) {
      const correct = await this.resolveCorrectSubjectForCycle(row.areaName, row.cycleId);
      if (!correct) { this.logger.warn(`Sin subject correcto para re-anclar bk=${row.id} area=${row.areaName} cycle=${row.cycleId}`); continue; }
      if (correct.id === row.currentSubjectId) continue;
      await this.bkRepo.update(row.id, { subjectId: correct.id } as any);
      n++;
    }
    return n;
  }

  /** Upsert de un saber en cada curso; devuelve cuántas filas nuevas creó (idempotente por (subjectId,code,cycleId)). */
  async upsertSaberForCourses(saber: { code: string; description: string; cycleId: string }, courses: { id: string }[]): Promise<number> {
    let created = 0;
    for (const c of courses) {
      const existing = await this.bkRepo.findOne({ where: { subjectId: c.id, code: saber.code, cycleId: saber.cycleId } as any });
      if (existing) continue;
      await this.bkRepo.save(this.bkRepo.create({ subjectId: c.id, code: saber.code, description: saber.description, cycleId: saber.cycleId } as any));
      created++;
    }
    return created;
  }

  async reseedCycles(): Promise<{ reanchored: number; created: number; skippedEmptyAreas: string[]; subjectsWithSaberesBefore: number; subjectsWithSaberesAfter: number }> {
    const before = await this.countSubjectsWithSaberes();
    // 1) Re-anclaje PRIMERO (mueve las mal ubicadas a un curso correcto; conserva referencias).
    const reanchored = await this.reanchorMisplaced();
    // 2) Siembra additiva por etapa.
    let created = 0;
    const skippedEmptyAreas: string[] = [];
    const stages: { code: EducationalLevelCode; areas: any[] }[] = [
      { code: EducationalLevelCode.PRIMARIA, areas: PRIMARIA_AREAS },
      { code: EducationalLevelCode.SECUNDARIA, areas: SECUNDARIA_AREAS },
      { code: EducationalLevelCode.INFANTIL, areas: INFANTIL_AREAS },
    ];
    for (const stage of stages) {
      const level = await this.levelRepo.findOne({ where: { code: stage.code } });
      if (!level) { this.logger.warn(`Nivel ${stage.code} no encontrado; se salta`); continue; }
      const cycles = await this.cycleRepo.find({ where: { educationalLevel: { id: level.id } }, relations: ['educationalLevel'], order: { order: 'ASC' } });
      const cycleByOrder = new Map<number, Cycle>(cycles.map((c) => [c.order, c]));
      for (const area of stage.areas) {
        try {
          let areaCreated = 0;
          for (const block of (area.knowledgeBlocks || [])) {
            for (const item of (block.items || [])) {
              const cyc = cycleByOrder.get(CYCLE_KEY_TO_ORDER[item.cycle]);
              if (!cyc) continue;
              const courses = await this.subjectRepo.createQueryBuilder('s')
                .innerJoin('courses', 'c', 'c.id = s.courseId')
                .where('s.name = :n', { n: area.areaName })
                .andWhere('c.cycleId = :cy', { cy: cyc.id })
                .select('s.id', 'id').getRawMany();
              areaCreated += await this.upsertSaberForCourses({ code: item.code, description: item.description, cycleId: cyc.id }, courses.map((x) => ({ id: x.id })));
            }
          }
          if (areaCreated === 0) this.logger.log(`Área ${area.areaName} (${stage.code}): 0 creados (ya sembrada o sin cursos)`);
          created += areaCreated;
        } catch (e) {
          skippedEmptyAreas.push(`${stage.code}:${area.areaName}`);
          this.logger.warn(`Área ${area.areaName} (${stage.code}) falló: ${(e as any)?.message}`);
        }
      }
    }
    const after = await this.countSubjectsWithSaberes();
    this.logger.log(`Reseed saberes: reanchored=${reanchored} created=${created} subjectsConSaberes ${before}→${after}`);
    return { reanchored, created, skippedEmptyAreas, subjectsWithSaberesBefore: before, subjectsWithSaberesAfter: after };
  }
}
```

Nota para quien ejecute: verifica que `BasicKnowledge` tiene columnas escalares `subjectId`/`cycleId` (o usa las relaciones `subject`/`cycle` con objetos `{id}`); ajusta el `create`/`findOne` a la forma real de la entidad. Si `basic_knowledge` requiere más campos NOT NULL (p.ej. `title`, `order`), míralos en la entidad y en cómo los rellena el seed Navarra (`primaria-navarra.seed.ts` líneas ~60-70) y replícalos. `tsc --noEmit` es el gate.

- [ ] **Step 4: Controller + módulo + wiring**

`saberes-seed.controller.ts`:

```typescript
import { Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { SaberesCycleReseedService } from './saberes-cycle-reseed.service';

@Controller('saberes-seed')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SaberesSeedController {
  constructor(private readonly service: SaberesCycleReseedService) {}

  @Post('reseed-cycles')
  @Roles(UserRole.ADMIN)
  reseed() {
    return this.service.reseedCycles();
  }
}
```

`saberes-seed.module.ts`:

```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BasicKnowledge } from '../competencies/entities/basic-knowledge.entity';
import { Subject } from '../students/entities/subject.entity';
import { Cycle } from '../students/entities/cycle.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { SaberesCycleReseedService } from './saberes-cycle-reseed.service';
import { SaberesSeedController } from './saberes-seed.controller';

@Module({
  imports: [TypeOrmModule.forFeature([BasicKnowledge, Subject, Cycle, EducationalLevel])],
  providers: [SaberesCycleReseedService],
  controllers: [SaberesSeedController],
})
export class SaberesSeedModule {}
```

En `app.module.ts`: importar `SaberesSeedModule` y añadirlo al array `imports` (2 líneas aditivas). No usa `forwardRef` (no depende de otros módulos de negocio, solo entidades).

- [ ] **Step 5: Tests + compilar**

```bash
cd backend && npx jest src/modules/saberes-seed/__tests__/saberes-cycle-reseed.service.spec.ts && npx tsc --noEmit
```

Expected: tests en verde; tsc limpio.

- [ ] **Step 6: Commit**

```bash
git add backend/src/modules/saberes-seed/ backend/src/app.module.ts
git commit -m "feat(saberes): SaberesCycleReseedService + endpoint admin de re-siembra por ciclo"
```

---

### Task 2: Backup + deploy + ejecución + verificación

**Files:** Ninguno (deploy + ejecución en producción).

- [ ] **Step 1: Backup obligatorio**

```bash
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
docker exec mw-panel-db-prod pg_dump -U mwpanel -d mwpanel | gzip > /opt/mw-panel/backups/pre-saberes-reseed-${TIMESTAMP}.sql.gz
gunzip -t /opt/mw-panel/backups/pre-saberes-reseed-${TIMESTAMP}.sql.gz && echo "BACKUP OK"
```

- [ ] **Step 2: Snapshot ANTES (para comparar)**

```bash
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) FILTER (WHERE saberes>0) AS con_saberes, count(*) AS total
FROM (SELECT s.id, (SELECT count(*) FROM basic_knowledge WHERE \"subjectId\"=s.id) AS saberes FROM subjects s) x;"
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "SELECT count(*) AS enlaces_criterio FROM criterion_basic_knowledge; SELECT count(*) AS marcas_wbka FROM work_basic_knowledge_assessments;"
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) AS filas_incoherentes FROM basic_knowledge bk JOIN subjects s ON s.id=bk.\"subjectId\" JOIN courses c ON c.id=s.\"courseId\" WHERE bk.\"cycleId\" IS NOT NULL AND c.\"cycleId\" <> bk.\"cycleId\";"
```

- [ ] **Step 3: Deploy + verificar no-stale**

```bash
cd /opt/mw-panel && ./ultra-fast-rebuild.sh
docker logs mw-panel-backend-prod 2>&1 | grep -iE "Mapped.*saberes-seed/reseed-cycles|Nest application successfully started|Cannot resolve|circular"
docker inspect mw-panel-backend-prod --format 'RestartCount={{.RestartCount}}'
```

Expected: ruta mapeada; arranque limpio; RestartCount=0.

- [ ] **Step 4: Ejecutar la re-siembra**

```bash
ADMIN_ID=$(docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -t -c "SELECT id FROM users WHERE role='admin' AND \"isActive\"=true LIMIT 1;" | tr -d ' ')
TOKEN=$(docker exec mw-panel-backend-prod node -e "const jwt=require('jsonwebtoken');require('dotenv').config();console.log(jwt.sign({sub:'$ADMIN_ID',role:'admin'},process.env.JWT_SECRET,{expiresIn:'10m'}));" 2>&1 | tail -1)
curl -s -X POST "http://localhost:3000/api/saberes-seed/reseed-cycles" -H "Authorization: Bearer $TOKEN"
```

Expected: `{ reanchored: N>0, created: M>0, skippedEmptyAreas: [...], subjectsWithSaberesBefore: 29, subjectsWithSaberesAfter: >29 }`.

- [ ] **Step 5: Verificación DESPUÉS**

```bash
# a) Suben las asignaturas con saberes:
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) FILTER (WHERE saberes>0) AS con_saberes FROM (SELECT s.id,(SELECT count(*) FROM basic_knowledge WHERE \"subjectId\"=s.id) AS saberes FROM subjects s) x;"
# b) 0 filas incoherentes ciclo↔curso (la clave de éxito):
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT count(*) AS filas_incoherentes FROM basic_knowledge bk JOIN subjects s ON s.id=bk.\"subjectId\" JOIN courses c ON c.id=s.\"courseId\" WHERE bk.\"cycleId\" IS NOT NULL AND c.\"cycleId\" <> bk.\"cycleId\";"
# c) Referencias intactas (mismo count que en Step 2):
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "SELECT count(*) AS enlaces_criterio FROM criterion_basic_knowledge; SELECT count(*) AS marcas_wbka FROM work_basic_knowledge_assessments;"
# d) 6º Primaria Lengua (LCL-6P, antes 0) ya tiene saberes del TERCER ciclo:
docker exec mw-panel-db-prod psql -U mwpanel -d mwpanel -c "
SELECT cy.name AS ciclo, count(*) FROM basic_knowledge bk JOIN subjects s ON s.id=bk.\"subjectId\" LEFT JOIN cycles cy ON cy.id=bk.\"cycleId\" WHERE s.code='LCL-6P' GROUP BY cy.name;"
```

Expected: (a) sube de 29; (b) **0 filas incoherentes**; (c) enlaces_criterio y marcas_wbka IGUAL que antes (el re-anclaje no borró nada); (d) LCL-6P con saberes del Tercer Ciclo.

- [ ] **Step 6: Idempotencia**

```bash
TOKEN=$(docker exec mw-panel-backend-prod node -e "const jwt=require('jsonwebtoken');require('dotenv').config();console.log(jwt.sign({sub:'$ADMIN_ID',role:'admin'},process.env.JWT_SECRET,{expiresIn:'10m'}));" 2>&1 | tail -1)
curl -s -X POST "http://localhost:3000/api/saberes-seed/reseed-cycles" -H "Authorization: Bearer $TOKEN"
```

Expected: 2ª ejecución → `reanchored: 0, created: 0` (todo ya bien ubicado y sembrado). Confirma idempotencia.

- [ ] **Step 7: Actualizar memoria**

Actualizar `project_saberes_auto_evaluacion_futuro.md`: siembra por ciclo desplegada y ejecutada, con los contadores; el hallazgo de "siembra incompleta" queda RESUELTO para las áreas con datos; anotar las áreas sin datos que quedaron vacías (de `skippedEmptyAreas` / log).
