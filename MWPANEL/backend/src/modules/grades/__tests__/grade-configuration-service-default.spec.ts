import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GradeConfigurationService } from '../services/grade-configuration.service';
import { GradeConfiguration, GradingScale } from '../entities/grade-configuration.entity';
import { Teacher } from '../../teachers/entities/teacher.entity';
import { Subject } from '../../students/entities/subject.entity';
import { Course } from '../../students/entities/course.entity';
import { EducationalLevel } from '../../students/entities/educational-level.entity';

describe('GradeConfigurationService.createDefaultConfiguration', () => {
  it('rechaza componentes que la agregación no puede calcular', () => {
    const svc = Object.create(GradeConfigurationService.prototype) as any;
    expect(() => svc.validateWeightConfiguration({
      participation: {
        weight: 100,
        enabled: true,
        minimumItems: 1,
        scale: GradingScale.NUMERIC_0_100,
      },
    })).toThrow('Componentes sin fuente de cálculo: participation');
  });

  it('crea la config con weightConfiguration = { cuaderno: 100% }', async () => {
    const gradeConfigRepo: any = {
      findOne: jest.fn().mockResolvedValue(null), // sin config duplicada
      create: jest.fn((x: any) => x),
      save: jest.fn(async (x: any) => x),
    };
    const teacherRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 't1' }) };
    const subjectRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 's1' }) };
    const courseRepo: any = { findOne: jest.fn() };
    const levelRepo: any = { findOne: jest.fn().mockResolvedValue({ id: 'l1' }) };

    const mod = await Test.createTestingModule({
      providers: [
        GradeConfigurationService,
        { provide: getRepositoryToken(GradeConfiguration), useValue: gradeConfigRepo },
        { provide: getRepositoryToken(Teacher), useValue: teacherRepo },
        { provide: getRepositoryToken(Subject), useValue: subjectRepo },
        { provide: getRepositoryToken(Course), useValue: courseRepo },
        { provide: getRepositoryToken(EducationalLevel), useValue: levelRepo },
      ],
    }).compile();
    const svc = mod.get(GradeConfigurationService);

    const result = await svc.createDefaultConfiguration('t1', 's1', 'l1');

    expect(result.weightConfiguration).toEqual({
      cuaderno: { weight: 100, enabled: true, minimumItems: 1, scale: 'numeric_0_100' },
    });
    expect(gradeConfigRepo.save).toHaveBeenCalled();
  });
});
