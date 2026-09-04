-- Secretaría 048 — un curso de MW Panel solo puede enlazarse una vez.
-- La operación administrativa comprueba además nombre + fechas exactos.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT mwpanel_academic_year_id
      FROM secretaria.academic_years
     WHERE mwpanel_academic_year_id IS NOT NULL
     GROUP BY mwpanel_academic_year_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'No se puede crear uq_secretaria_academic_years_mwpanel: existen enlaces duplicados';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_secretaria_academic_years_mwpanel
  ON secretaria.academic_years(mwpanel_academic_year_id)
  WHERE mwpanel_academic_year_id IS NOT NULL;

COMMENT ON COLUMN secretaria.academic_years.mwpanel_academic_year_id IS
  'Enlace único a public.academic_years, asignado por la operación admin de coincidencia exacta nombre+fechas.';

-- El enlace forma parte de la organización académica y debe quedar en el
-- historial administrativo existente. Reutilizamos el trigger canónico de
-- Secretaría (también emite su invalidación en tiempo real) en vez de crear un
-- segundo libro de auditoría para el mismo agregado.
DO $$
BEGIN
  IF to_regprocedure('secretaria.fn_audit()') IS NULL THEN
    RAISE EXCEPTION 'Falta secretaria.fn_audit(); aplique primero las migraciones base de Secretaría';
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM pg_trigger
     WHERE tgrelid = 'secretaria.academic_years'::regclass
       AND tgname = 'trg_audit_academic_years'
       AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_audit_academic_years
      AFTER INSERT OR UPDATE OR DELETE ON secretaria.academic_years
      FOR EACH ROW EXECUTE FUNCTION secretaria.fn_audit();
  END IF;
END $$;

COMMIT;
