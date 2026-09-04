-- Secretaría 050 — profesores adicionales por grupo (co-docencia / sustituciones).
-- El titular (groups.teacher_id) no se toca. group_teachers guarda solo a los
-- adicionales, gestionados a mano desde el catálogo (sin fechas de vigencia).
BEGIN;

CREATE TABLE IF NOT EXISTS secretaria.group_teachers (
  group_id   uuid NOT NULL REFERENCES secretaria.groups(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES secretaria.teachers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, teacher_id)
);

-- Fuente única de "qué profesores están asociados a este grupo" (titular ∪ adicionales).
-- Todo el control de acceso RGPD por profesor debe consultar esta vista, no teacher_id a solas.
CREATE OR REPLACE VIEW secretaria.v_group_all_teachers AS
  SELECT id AS group_id, teacher_id
    FROM secretaria.groups
   WHERE teacher_id IS NOT NULL
  UNION
  SELECT group_id, teacher_id
    FROM secretaria.group_teachers;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema='secretaria' AND table_name='group_teachers'
  ) THEN
    RAISE EXCEPTION 'Verificación 050 fallida: falta secretaria.group_teachers';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.views
     WHERE table_schema='secretaria' AND table_name='v_group_all_teachers'
  ) THEN
    RAISE EXCEPTION 'Verificación 050 fallida: falta secretaria.v_group_all_teachers';
  END IF;
END $$;

COMMIT;
