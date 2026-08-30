import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Student } from '../../students/entities/student.entity';
import { SettingsService } from '../../settings/settings.service';
import { SettingCategory } from '../../settings/entities/system-setting.entity';

const SETTING_KEY = 'family_report_visibility';

export interface FamilyReportVisibilityConfig {
  global: boolean;
  byCourse: Record<string, boolean>;
  byStudent: Record<string, boolean>;
}

const DEFAULT_CONFIG: FamilyReportVisibilityConfig = {
  global: false,
  byCourse: {},
  byStudent: {},
};

/**
 * Control admin de la visibilidad del boletín (PDF) para familia/alumno, con
 * jerarquía de 3 niveles (más específico gana): alumno > curso > global.
 * Persistido como JSON en system_settings (SettingsService), sin tabla nueva.
 */
@Injectable()
export class FamilyReportVisibilityService {
  constructor(
    @InjectRepository(Student)
    private readonly studentsRepository: Repository<Student>,
    private readonly settingsService: SettingsService,
  ) {}

  async getConfig(): Promise<FamilyReportVisibilityConfig> {
    const raw = await this.settingsService.getJSON<Partial<FamilyReportVisibilityConfig>>(
      SETTING_KEY,
      DEFAULT_CONFIG,
    );
    // Defensivo: si el JSON guardado viene incompleto/corrupto, se rellena con defaults.
    return {
      global: typeof raw?.global === 'boolean' ? raw.global : DEFAULT_CONFIG.global,
      byCourse: raw?.byCourse && typeof raw.byCourse === 'object' ? raw.byCourse : {},
      byStudent: raw?.byStudent && typeof raw.byStudent === 'object' ? raw.byStudent : {},
    };
  }

  private async saveConfig(config: FamilyReportVisibilityConfig): Promise<void> {
    await this.settingsService.upsert(SETTING_KEY, config, {
      name: 'Visibilidad de boletín para familias',
      description:
        'Control admin (global/curso/alumno) de si familia/alumno pueden descargar el boletín PDF.',
      category: SettingCategory.GENERAL,
    });
  }

  async setGlobal(enabled: boolean): Promise<FamilyReportVisibilityConfig> {
    const config = await this.getConfig();
    config.global = enabled;
    await this.saveConfig(config);
    return config;
  }

  async setCourse(courseId: string, enabled: boolean | null): Promise<FamilyReportVisibilityConfig> {
    const config = await this.getConfig();
    if (enabled === null || enabled === undefined) {
      delete config.byCourse[courseId];
    } else {
      config.byCourse[courseId] = enabled;
    }
    await this.saveConfig(config);
    return config;
  }

  async setStudent(studentId: string, enabled: boolean | null): Promise<FamilyReportVisibilityConfig> {
    const config = await this.getConfig();
    if (enabled === null || enabled === undefined) {
      delete config.byStudent[studentId];
    } else {
      config.byStudent[studentId] = enabled;
    }
    await this.saveConfig(config);
    return config;
  }

  /**
   * Cursos del alumno: el curso directo (`student.course`) más los cursos de
   * TODOS sus grupos-clase (`classGroups.courses`), ya que un alumno puede
   * cursar asignaturas de un grupo que combina varios cursos (p.ej. mixto).
   * Fuente elegida por ser la más robusta: no depende de si existe expediente
   * o asignaciones de asignatura para el año en curso.
   */
  private async getStudentCourseIds(studentId: string): Promise<string[]> {
    const student = await this.studentsRepository.findOne({
      where: { id: studentId },
      relations: ['course', 'classGroups', 'classGroups.courses'],
    });
    if (!student) return [];

    const ids = new Set<string>();
    if ((student as any).course?.id) ids.add((student as any).course.id);
    for (const cg of student.classGroups || []) {
      for (const c of (cg as any).courses || []) {
        if (c?.id) ids.add(c.id);
      }
    }
    return Array.from(ids);
  }

  /**
   * Resolución jerárquica: alumno (si definido) > curso (si algún curso del
   * alumno tiene override; TRUE si ALGUNO es true, si no FALSE si alguno es
   * false, si no queda indefinido) > global.
   */
  async resolveForStudent(studentId: string): Promise<boolean> {
    const config = await this.getConfig();

    if (typeof config.byStudent[studentId] === 'boolean') {
      return config.byStudent[studentId];
    }

    const courseIds = await this.getStudentCourseIds(studentId);
    if (courseIds.length > 0) {
      const values = courseIds
        .map((id) => config.byCourse[id])
        .filter((v) => typeof v === 'boolean');
      if (values.some((v) => v === true)) return true;
      if (values.some((v) => v === false)) return false;
    }

    return config.global;
  }
}
