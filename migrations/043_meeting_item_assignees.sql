-- =====================================================================
-- Secretaría — Migración 043: varios responsables por punto de reunión
--
-- Aditiva e idempotente: la columna meeting_items.assignee_teacher_id se
-- conserva para compatibilidad y sus valores existentes se copian a la
-- nueva relación normalizada.
-- =====================================================================
SET search_path TO secretaria, public;

CREATE TABLE IF NOT EXISTS secretaria.meeting_item_assignees (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  meeting_item_id uuid NOT NULL
    REFERENCES secretaria.meeting_items(id) ON DELETE CASCADE,
  teacher_id      uuid NOT NULL
    REFERENCES secretaria.teachers(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Evita que un mismo profesor se asocie dos veces al mismo punto y cubre
-- las consultas de responsables por meeting_item_id.
CREATE UNIQUE INDEX IF NOT EXISTS uq_meeting_item_assignees_item_teacher
  ON secretaria.meeting_item_assignees (meeting_item_id, teacher_id);

-- Índice inverso para localizar los puntos asignados a un profesor.
CREATE INDEX IF NOT EXISTS idx_meeting_item_assignees_teacher
  ON secretaria.meeting_item_assignees (teacher_id);

-- Mantiene operativos los clientes/backend anteriores durante un despliegue
-- escalonado: cualquier escritura en la columna singular se refleja en la
-- nueva relación. El backend plural conserva también esa columna con el
-- primer responsable, por lo que ambos contratos pueden convivir.
CREATE OR REPLACE FUNCTION secretaria.fn_sync_meeting_item_legacy_assignee()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assignee_teacher_id IS NOT NULL THEN
      INSERT INTO secretaria.meeting_item_assignees (meeting_item_id, teacher_id)
      VALUES (NEW.id, NEW.assignee_teacher_id)
      ON CONFLICT (meeting_item_id, teacher_id) DO NOTHING;
    END IF;
  ELSIF OLD.assignee_teacher_id IS DISTINCT FROM NEW.assignee_teacher_id THEN
    DELETE FROM secretaria.meeting_item_assignees
    WHERE meeting_item_id = NEW.id;

    IF NEW.assignee_teacher_id IS NOT NULL THEN
      INSERT INTO secretaria.meeting_item_assignees (meeting_item_id, teacher_id)
      VALUES (NEW.id, NEW.assignee_teacher_id)
      ON CONFLICT (meeting_item_id, teacher_id) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_meeting_item_legacy_assignee
  ON secretaria.meeting_items;
CREATE TRIGGER trg_sync_meeting_item_legacy_assignee
  AFTER INSERT OR UPDATE OF assignee_teacher_id
  ON secretaria.meeting_items
  FOR EACH ROW EXECUTE FUNCTION secretaria.fn_sync_meeting_item_legacy_assignee();

-- Migra el responsable único previo sin duplicar filas al reaplicar el SQL.
INSERT INTO secretaria.meeting_item_assignees (meeting_item_id, teacher_id)
SELECT mi.id, mi.assignee_teacher_id
FROM secretaria.meeting_items mi
WHERE mi.assignee_teacher_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Las asignaciones forman parte del historial sensible de reuniones.
-- fn_audit registra el cambio y, desde la migración 026, emite NOTIFY.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.triggers
    WHERE trigger_schema = 'secretaria'
      AND event_object_table = 'meeting_item_assignees'
      AND trigger_name = 'trg_audit_meeting_item_assignees'
  ) THEN
    CREATE TRIGGER trg_audit_meeting_item_assignees
      AFTER INSERT OR UPDATE OR DELETE
      ON secretaria.meeting_item_assignees
      FOR EACH ROW EXECUTE FUNCTION secretaria.fn_audit();
  END IF;
END $$;
