import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FamilySettings } from '../entities/family-settings.entity';
import { UpdateFamilySettingsDto } from '../dto/update-family-settings.dto';

// Defaults mirror the initial useState() values in
// frontend/src/pages/family/FamilySettingsPage.tsx (Communication/
// EmergencyContact/Privacy tabs + per-child permissions table) so the UI
// renders sensible values on first load, before the family has saved anything.
const DEFAULT_FAMILY_SETTINGS = {
  communication: {
    preferredMethod: 'email',
    allowTeacherDirectContact: true,
    allowAdminContact: true,
    receiveNewsletters: true,
    receiveEventInvitations: true,
    language: 'es',
  },
  emergencyContact: {
    name: '',
    relationship: '',
    phone: '',
    alternativePhone: '',
    email: '',
    address: '',
    isAuthorizedPickup: false,
    notes: '',
  },
  privacy: {
    shareContactWithOtherParents: false,
    allowPhotoSharing: true,
    allowDataForResearch: false,
    marketingCommunications: false,
    thirdPartySharing: false,
  },
  // Keyed by studentId: { [studentId]: { viewGrades, viewAttendance, ... } }.
  // Left empty by default -- the frontend decides what to show per child
  // (e.g. "no override saved yet" == treat as fully allowed) rather than the
  // backend guessing defaults for students it doesn't need to know about here.
  childPermissions: {} as Record<string, any>,
};

@Injectable()
export class FamilySettingsService {
  constructor(
    @InjectRepository(FamilySettings)
    private readonly familySettingsRepository: Repository<FamilySettings>,
  ) {}

  // Deep-ish merge: top-level slices (communication/emergencyContact/privacy/
  // childPermissions) are merged key-by-key over the defaults, so a partial
  // PATCH from one tab never wipes fields saved by another tab or the
  // defaults. Mirrors teachers/services/teacher-settings.service.ts.
  private mergeWithDefaults(stored: Record<string, any> | undefined): Record<string, any> {
    const merged: Record<string, any> = {};
    const allSliceKeys = new Set([
      ...Object.keys(DEFAULT_FAMILY_SETTINGS),
      ...Object.keys(stored || {}),
    ]);
    for (const key of allSliceKeys) {
      const defaultSlice = (DEFAULT_FAMILY_SETTINGS as Record<string, any>)[key];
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

  async getSettings(familyId: string): Promise<Record<string, any>> {
    const row = await this.familySettingsRepository.findOne({ where: { familyId } });
    return this.mergeWithDefaults(row?.settings);
  }

  async updateSettings(
    familyId: string,
    patch: UpdateFamilySettingsDto,
  ): Promise<Record<string, any>> {
    let row = await this.familySettingsRepository.findOne({ where: { familyId } });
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
      await this.familySettingsRepository.save(row);
    } else {
      row = this.familySettingsRepository.create({ familyId, settings: nextStored });
      await this.familySettingsRepository.save(row);
    }

    return this.mergeWithDefaults(nextStored);
  }
}
