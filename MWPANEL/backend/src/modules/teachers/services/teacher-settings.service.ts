import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeacherSettings } from '../entities/teacher-settings.entity';
import { UpdateTeacherSettingsDto } from '../dto/update-teacher-settings.dto';

// Defaults mirror the initial useState() values in
// frontend/src/pages/teacher/TeacherSettingsPage.tsx so the UI renders
// sensible values on first load, before the teacher has saved anything.
const DEFAULT_TEACHER_SETTINGS = {
  notifications: {
    emailNotifications: true,
    smsNotifications: false,
    newStudentAssignment: true,
    taskSubmissions: true,
    parentMessages: true,
    systemAnnouncements: true,
    scheduleChanges: true,
    emergencyAlerts: true,
  },
  calendar: {
    defaultView: 'week',
    weekStartsOn: 1,
    showWeekends: false,
    timeFormat: '24h',
    defaultReminderTime: 15,
  },
  officeHours: {
    enabled: false,
  },
  evaluation: {
    defaultMaxPoints: 10,
    allowLateSubmissions: true,
    latePenaltyPercentage: 10,
    autoGradeOnSubmission: false,
    sendGradeNotifications: true,
    requireComments: false,
  },
};

@Injectable()
export class TeacherSettingsService {
  constructor(
    @InjectRepository(TeacherSettings)
    private readonly teacherSettingsRepository: Repository<TeacherSettings>,
  ) {}

  // Deep-ish merge: top-level slices (notifications/calendar/officeHours/
  // evaluation) are merged key-by-key over the defaults, so a partial PATCH
  // from one tab never wipes fields saved by another tab or the defaults.
  private mergeWithDefaults(stored: Record<string, any> | undefined): Record<string, any> {
    const merged: Record<string, any> = {};
    const allSliceKeys = new Set([
      ...Object.keys(DEFAULT_TEACHER_SETTINGS),
      ...Object.keys(stored || {}),
    ]);
    for (const key of allSliceKeys) {
      const defaultSlice = (DEFAULT_TEACHER_SETTINGS as Record<string, any>)[key];
      const storedSlice = stored?.[key];
      if (
        defaultSlice && typeof defaultSlice === 'object' && !Array.isArray(defaultSlice) &&
        storedSlice && typeof storedSlice === 'object' && !Array.isArray(storedSlice)
      ) {
        merged[key] = { ...defaultSlice, ...storedSlice };
      } else if (storedSlice !== undefined) {
        merged[key] = storedSlice;
      } else {
        merged[key] = defaultSlice;
      }
    }
    return merged;
  }

  async getSettings(teacherId: string): Promise<Record<string, any>> {
    const row = await this.teacherSettingsRepository.findOne({ where: { teacherId } });
    return this.mergeWithDefaults(row?.settings);
  }

  async updateSettings(
    teacherId: string,
    patch: UpdateTeacherSettingsDto,
  ): Promise<Record<string, any>> {
    let row = await this.teacherSettingsRepository.findOne({ where: { teacherId } });
    const currentStored = row?.settings || {};

    // Merge each patched slice over whatever is already stored (not over the
    // defaults), so we persist only what's needed while still returning the
    // full merged-with-defaults view to the caller.
    const nextStored: Record<string, any> = { ...currentStored };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      const existingSlice = currentStored[key];
      nextStored[key] =
        existingSlice && typeof existingSlice === 'object' && !Array.isArray(existingSlice) &&
        value && typeof value === 'object' && !Array.isArray(value)
          ? { ...existingSlice, ...value }
          : value;
    }

    if (row) {
      row.settings = nextStored;
      await this.teacherSettingsRepository.save(row);
    } else {
      row = this.teacherSettingsRepository.create({ teacherId, settings: nextStored });
      await this.teacherSettingsRepository.save(row);
    }

    return this.mergeWithDefaults(nextStored);
  }
}
