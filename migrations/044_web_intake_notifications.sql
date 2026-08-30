-- 044_web_intake_notifications.sql
-- Cola persistente de solicitudes recibidas desde la pasarela web.
--
-- Una solicitud pertenece a una familia y puede contener varios alumnos. La
-- revisión se marca por alumno para que cada hijo desaparezca del contador de
-- pendientes de forma independiente.

BEGIN;

CREATE TABLE IF NOT EXISTS secretaria.web_intake_submissions (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  family_id   uuid NOT NULL REFERENCES secretaria.families(id) ON DELETE CASCADE,
  web_ref     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_web_intake_submissions_family
  ON secretaria.web_intake_submissions(family_id);

CREATE TABLE IF NOT EXISTS secretaria.web_intake_submission_students (
  submission_id uuid NOT NULL REFERENCES secretaria.web_intake_submissions(id) ON DELETE CASCADE,
  student_id    uuid NOT NULL REFERENCES secretaria.students(id) ON DELETE CASCADE,
  reviewed_at   timestamptz,
  reviewed_by   uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, student_id),
  UNIQUE (student_id)
);

CREATE INDEX IF NOT EXISTS idx_web_intake_students_pending
  ON secretaria.web_intake_submission_students(submission_id, student_id)
  WHERE reviewed_at IS NULL;

-- Compatibilidad con las solicitudes recibidas antes de esta migración. El
-- marker histórico vive en families.notes; solo se incorporan familias con al
-- menos un alumno que todavía tenga alguna matrícula en preinscrito.
INSERT INTO secretaria.web_intake_submissions(family_id, web_ref, created_at)
SELECT f.id,
       CASE
         WHEN position('#' IN f.notes) > 0
           THEN NULLIF(btrim(split_part(f.notes, '#', 2)), '')
         ELSE NULL
       END,
       f.created_at
FROM secretaria.families f
WHERE f.notes LIKE 'Preinscripción web%'
  AND EXISTS (
    SELECT 1
    FROM secretaria.students s
    JOIN secretaria.enrollments e ON e.student_id = s.id
    WHERE s.family_id = f.id
      AND e.status = 'preinscrito'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM secretaria.web_intake_submissions wis
    WHERE wis.family_id = f.id
  );

INSERT INTO secretaria.web_intake_submission_students(submission_id, student_id)
SELECT wis.id, s.id
FROM secretaria.families f
JOIN LATERAL (
  SELECT candidate.id
  FROM secretaria.web_intake_submissions candidate
  WHERE candidate.family_id = f.id
  ORDER BY candidate.created_at, candidate.id
  LIMIT 1
) wis ON true
JOIN secretaria.students s ON s.family_id = f.id
WHERE f.notes LIKE 'Preinscripción web%'
  -- La pasarela crea familia y alumnos en la misma transacción. Acotar por
  -- fecha evita que, si esta migración se reaplica meses después, un hermano
  -- añadido manualmente a esa familia se convierta en aviso de origen web.
  AND s.created_at >= f.created_at
  AND s.created_at <= f.created_at + interval '1 hour'
  AND EXISTS (
    SELECT 1
    FROM secretaria.enrollments e
    WHERE e.student_id = s.id
      AND e.status = 'preinscrito'
  )
ON CONFLICT (student_id) DO NOTHING;

-- Ambas tablas alimentan un único topic de UI. La función existe desde la
-- migración 029 y emite un payload mínimo, sin datos personales.
DROP TRIGGER IF EXISTS trg_notify_change ON secretaria.web_intake_submissions;
CREATE TRIGGER trg_notify_change
AFTER INSERT OR UPDATE OR DELETE ON secretaria.web_intake_submissions
FOR EACH ROW EXECUTE FUNCTION secretaria.fn_notify_change();

DROP TRIGGER IF EXISTS trg_notify_change ON secretaria.web_intake_submission_students;
CREATE TRIGGER trg_notify_change
AFTER INSERT OR UPDATE OR DELETE ON secretaria.web_intake_submission_students
FOR EACH ROW EXECUTE FUNCTION secretaria.fn_notify_change();

COMMIT;
