import { IsObject, IsOptional } from 'class-validator';

// Permissive/partial by design: each tab in TeacherSettingsPage.tsx PATCHes
// only its own slice (e.g. { notifications: {...} }). We deliberately do NOT
// use @ValidateNested()/@Type() with strict nested DTO classes here: the
// global ValidationPipe runs with `whitelist: true`, which would silently
// strip any nested property not explicitly decorated (e.g. future per-day
// "officeHours.monday = { start, end }" fields, currently marked
// "en desarrollo" in the frontend). Validating only that each top-level slice
// is a plain object -- and letting its contents pass through untouched --
// guarantees the whole settings object the UI sends is preserved as jsonb,
// as required by the service's upsert/merge behavior.
export class UpdateTeacherSettingsDto {
  @IsOptional()
  @IsObject()
  notifications?: Record<string, any>;

  @IsOptional()
  @IsObject()
  calendar?: Record<string, any>;

  @IsOptional()
  @IsObject()
  officeHours?: Record<string, any>;

  @IsOptional()
  @IsObject()
  evaluation?: Record<string, any>;
}
