import { IsObject, IsOptional } from 'class-validator';

// Permissive/partial by design: each tab in FamilySettingsPage.tsx PATCHes
// only its own slice (e.g. { emergencyContact: {...} }). We deliberately do NOT
// use @ValidateNested()/@Type() with strict nested DTO classes here: the
// global ValidationPipe runs with `whitelist: true`, which would silently
// strip any nested property not explicitly decorated. This exact bug already
// bit the family-notification-preferences DTO before it had decorators.
// Validating only that each top-level slice is a plain object -- and letting
// its contents pass through untouched -- guarantees the whole settings object
// the UI sends is preserved as jsonb, as required by the service's
// upsert/merge behavior. Mirrors modules/teachers/dto/update-teacher-settings.dto.ts.
export class UpdateFamilySettingsDto {
  @IsOptional()
  @IsObject()
  communication?: Record<string, any>;

  @IsOptional()
  @IsObject()
  emergencyContact?: Record<string, any>;

  @IsOptional()
  @IsObject()
  privacy?: Record<string, any>;

  // Keyed by studentId: { [studentId]: { viewGrades, viewAttendance, ... } }
  @IsOptional()
  @IsObject()
  childPermissions?: Record<string, any>;
}
