-- 045_student_document_number.sql
-- Documento de identidad opcional del alumno (DNI/NIE/NIF/pasaporte).

BEGIN;

ALTER TABLE secretaria.students
  ADD COLUMN IF NOT EXISTS document_number varchar;

COMMENT ON COLUMN secretaria.students.document_number IS
  'Documento de identidad opcional del alumno: DNI, NIE, NIF o pasaporte';

-- Recupera de MW Panel los documentos de alumnos ya vinculados. El bloque es
-- condicional para que la migración siga siendo aplicable en instalaciones de
-- Secretaría que no tengan las tablas de MW Panel en la misma base de datos.
DO $backfill$
BEGIN
  IF to_regclass('public.students') IS NOT NULL
     AND to_regclass('public.user_profiles') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='user_profiles' AND column_name='documentNumber'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='user_profiles' AND column_name='dni'
     ) THEN
    EXECUTE $sql$
      UPDATE secretaria.students sec
         SET document_number = upper(regexp_replace(
               COALESCE(
                 NULLIF(btrim(up."documentNumber"), ''),
                 NULLIF(btrim(up.dni), '')
               ),
               '[[:space:]]+', '', 'g'
             ))
        FROM public.students mw
        JOIN public.user_profiles up ON up."userId" = mw."userId"
       WHERE sec.mwpanel_student_id = mw.id
         AND NULLIF(btrim(sec.document_number), '') IS NULL
         AND COALESCE(
               NULLIF(btrim(up."documentNumber"), ''),
               NULLIF(btrim(up.dni), '')
             ) IS NOT NULL
    $sql$;
  END IF;
END
$backfill$;

COMMIT;
