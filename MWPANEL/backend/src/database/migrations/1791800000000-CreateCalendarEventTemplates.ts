import { MigrationInterface, QueryRunner } from 'typeorm';

// New standalone table for calendar admin "Plantillas de Eventos" (see
// AdminCalendarPage.tsx). Previously getEventTemplates()/createEventTemplate()/
// removeEventTemplate() in calendar.service.ts operated on a hardcoded static
// array, so nothing an admin created or deleted ever persisted. This table
// gives the CRUD real storage. Not related to `calendar_events` (a template
// is not a real event) so no FK to it; createdBy is a loose reference to
// `users` (nullable, no FK) to avoid coupling to user deletion behavior.
export class CreateCalendarEventTemplates1791800000000 implements MigrationInterface {
  name = 'CreateCalendarEventTemplates1791800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "calendar_event_templates" (
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
      "name" character varying(255) NOT NULL,
      "type" character varying(50) NOT NULL,
      "description" text,
      "defaultDuration" integer NOT NULL DEFAULT 1,
      "recurrencePattern" character varying(20),
      "createdBy" uuid,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "PK_calendar_event_templates" PRIMARY KEY ("id")
    );`);

    // Seed the 4 legacy static templates exactly once, so admins keep the
    // defaults they already see today (duration converted from the old
    // minutes-based value to the hours-based `defaultDuration` the frontend
    // form actually asks for: "Duración por Defecto (horas)").
    await q.query(`
      INSERT INTO "calendar_event_templates" ("name", "type", "description", "defaultDuration", "recurrencePattern")
      SELECT * FROM (VALUES
        ('Examen Final', 'test_yourself', 'Plantilla para exámenes finales', 2, NULL::varchar),
        ('Reunión de Padres', 'meeting', 'Plantilla para reuniones con familias', 1, NULL::varchar),
        ('Excursión', 'excursion', 'Plantilla para excursiones escolares', 8, NULL::varchar),
        ('Festividad Escolar', 'festival', 'Plantilla para festividades escolares', 4, NULL::varchar)
      ) AS seed(name, type, description, "defaultDuration", "recurrencePattern")
      WHERE NOT EXISTS (SELECT 1 FROM "calendar_event_templates");
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "calendar_event_templates";`);
  }
}
