import {
  resolveClonedAssignmentGroups,
  shiftAcademicYearDate,
  YearStructureRolloverService,
} from './year-structure-rollover.service';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { TutoringGroup } from '../../tutoring/entities/tutoring-group.entity';
import { EvaluationPeriod } from '../../evaluations/entities/evaluation-period.entity';

describe('resolveClonedAssignmentGroups', () => {
  const map = new Map([['g1', 'n1'], ['g2', 'n2']]);

  it('remapea las ids de grupo viejas a las nuevas', () => {
    const r = resolveClonedAssignmentGroups(['g1', 'g2'], null, map);
    expect(r.classGroupIds).toEqual(['n1', 'n2']);
    expect(r.legacyClassGroupId).toBeNull();
    expect(r.warning).toBeNull();
  });

  it('remapea el classGroupId legacy', () => {
    const r = resolveClonedAssignmentGroups([], 'g1', map);
    expect(r.legacyClassGroupId).toBe('n1');
    expect(r.classGroupIds).toEqual(['n1']);
    expect(r.warning).toBeNull();
  });

  it('descarta grupos no mapeables y avisa', () => {
    const r = resolveClonedAssignmentGroups(['g1', 'gX'], null, map);
    expect(r.classGroupIds).toEqual(['n1']);
    expect(r.warning).toMatch(/no mapeable|sin mapear/i);
  });

  it('sin grupos mapeables → classGroupIds vacío + warning', () => {
    const r = resolveClonedAssignmentGroups(['gX'], null, map);
    expect(r.classGroupIds).toEqual([]);
    expect(r.warning).toBeTruthy();
  });
});

describe('shiftAcademicYearDate', () => {
  it('desplaza el periodo al curso siguiente conservando mes y día', () => {
    const shifted = shiftAcademicYearDate(new Date('2026-03-28T00:00:00Z'), 1);
    expect(shifted.toISOString().slice(0, 10)).toBe('2027-03-28');
  });
});

describe('YearStructureRolloverService.getReadiness', () => {
  it('solo declara preparado un curso con grupos, asignaciones y periodos', async () => {
    const counts = new Map<any, number>([
      [ClassGroup, 6],
      [SubjectAssignment, 0],
      [EvaluationPeriod, 1],
      [TutoringGroup, 2],
    ]);
    const yearRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'target-year' }),
      manager: {
        getRepository: jest.fn((entity) => ({
          count: jest.fn().mockResolvedValue(counts.get(entity)),
        })),
      },
    };
    const service = new YearStructureRolloverService(yearRepo as any);

    await expect(service.getReadiness('target-year')).resolves.toEqual({
      ready: false,
      classGroups: 6,
      subjectAssignments: 0,
      evaluationPeriods: 1,
      tutoringGroups: 2,
    });
  });
});
