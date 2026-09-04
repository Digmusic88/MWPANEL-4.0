-- Verificación READ-ONLY del contrato de integración Secretaría -> MW Panel (SP-7).
-- Solo lee information_schema y hace SELECT ... LIMIT 1. No muta nada.
-- Falla con RAISE EXCEPTION (psql exit != 0 con ON_ERROR_STOP) si la superficie cambió.
DO $$
DECLARE
    v_missing text := '';
    v_rec record;
BEGIN
    -- (1) Columnas public.* de MW Panel de las que depende Secretaría
    FOR v_rec IN
        SELECT * FROM (VALUES
            ('public','students','id'),
            ('public','students','enrollmentNumber'),
            ('public','students','birthDate'),
            ('public','students','photoUrl'),
            ('public','students','userId'),
            ('public','students','educationalLevelId'),
            ('public','students','courseId'),
            ('public','educational_levels','id'),
            ('public','educational_levels','name'),
            ('public','courses','id'),
            ('public','courses','name'),
            ('public','teachers','id'),
            ('public','teachers','userId'),
            ('public','teachers','employeeNumber'),
            ('public','teachers','specialties'),
            ('public','users','id'),
            ('public','users','email'),
            ('public','users','passwordHash'),
            ('public','users','role'),
            ('public','users','isActive'),
            ('public','integration_api_keys','id'),
            ('public','integration_api_keys','owner_user_id'),
            ('public','integration_api_keys','name'),
            ('public','integration_api_keys','purpose'),
            ('public','integration_api_keys','secret_hash'),
            ('public','integration_api_keys','key_prefix'),
            ('public','integration_api_keys','scopes'),
            ('public','integration_api_keys','created_by_platform'),
            ('public','integration_api_keys','created_at'),
            ('public','integration_api_keys','last_used_at'),
            ('public','integration_api_keys','last_used_platform'),
            ('public','integration_api_keys','expires_at'),
            ('public','integration_api_keys','revoked_at'),
            ('public','user_profiles','id'),
            ('public','user_profiles','userId'),
            ('public','user_profiles','firstName'),
            ('public','user_profiles','lastName'),
            ('public','attendance_records','studentId'),
            ('public','attendance_records','date'),
            ('public','attendance_records','status'),
            ('public','attendance_records','academicYearId'),
            ('public','academic_years','id'),
            ('public','academic_years','name'),
            ('public','academic_years','startDate'),
            ('public','academic_years','endDate'),
            ('public','academic_years','isCurrent'),
            ('public','academic_records','id'),
            ('public','academic_records','studentId'),
            ('public','academic_records','academicYear'),
            ('public','academic_records','finalGPA'),
            ('public','academic_records','isActive'),
            ('public','academic_record_entries','academicRecordId'),
            ('public','academic_record_entries','subjectAssignmentId'),
            ('public','academic_record_entries','numericValue'),
            ('public','academic_record_entries','period'),
            ('public','academic_record_entries','isPassing'),
            ('public','academic_record_entries','type'),
            ('public','subject_assignments','id'),
            ('public','subject_assignments','subjectId'),
            ('public','subjects','id'),
            ('public','subjects','name')
        ) AS t(sch, tbl, col)
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns c
            WHERE c.table_schema = v_rec.sch
              AND c.table_name = v_rec.tbl
              AND c.column_name = v_rec.col
        ) THEN
            v_missing := v_missing || format(E'\n  - falta columna %s.%s.%s', v_rec.sch, v_rec.tbl, v_rec.col);
        END IF;
    END LOOP;

    -- (2) Columnas de salida esperadas de las 2 vistas puente
    FOR v_rec IN
        SELECT * FROM (VALUES
            ('v_alumnos_escuela','mwpanel_student_id'),
            ('v_alumnos_escuela','enrollment_number'),
            ('v_alumnos_escuela','birth_date'),
            ('v_alumnos_escuela','photo_url'),
            ('v_alumnos_escuela','first_name'),
            ('v_alumnos_escuela','last_name'),
            ('v_alumnos_escuela','etapa'),
            ('v_alumnos_escuela','curso'),
            ('v_alumnos_escuela','email'),
            ('v_docentes_mwpanel','mwpanel_teacher_id'),
            ('v_docentes_mwpanel','user_id'),
            ('v_docentes_mwpanel','email'),
            ('v_docentes_mwpanel','full_name'),
            ('v_docentes_mwpanel','employee_number'),
            ('v_docentes_mwpanel','specialties')
        ) AS t(vw, col)
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns c
            WHERE c.table_schema = 'secretaria'
              AND c.table_name = v_rec.vw
              AND c.column_name = v_rec.col
        ) THEN
            v_missing := v_missing || format(E'\n  - vista secretaria.%s sin columna de salida %s', v_rec.vw, v_rec.col);
        END IF;
    END LOOP;

    -- (3) Las vistas resuelven (ejecutan sin error)
    BEGIN
        PERFORM 1 FROM secretaria.v_alumnos_escuela LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
        v_missing := v_missing || format(E'\n  - secretaria.v_alumnos_escuela NO resuelve: %s', SQLERRM);
    END;
    BEGIN
        PERFORM 1 FROM secretaria.v_docentes_mwpanel LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
        v_missing := v_missing || format(E'\n  - secretaria.v_docentes_mwpanel NO resuelve: %s', SQLERRM);
    END;

    -- (4) El enlace de curso debe ser único y cualquier cambio debe quedar
    -- registrado por el mecanismo canónico de auditoría de Secretaría.
    IF NOT EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_schema = 'secretaria'
           AND table_name = 'academic_years'
           AND column_name = 'mwpanel_academic_year_id'
    ) THEN
        v_missing := v_missing || E'\n  - falta columna secretaria.academic_years.mwpanel_academic_year_id';
    END IF;
    IF to_regclass('secretaria.uq_secretaria_academic_years_mwpanel') IS NULL THEN
        v_missing := v_missing || E'\n  - falta índice único uq_secretaria_academic_years_mwpanel';
    END IF;
    IF to_regprocedure('secretaria.fn_audit()') IS NULL THEN
        v_missing := v_missing || E'\n  - falta función canónica secretaria.fn_audit()';
    END IF;
    IF NOT EXISTS (
        SELECT 1
          FROM pg_trigger
         WHERE tgrelid = 'secretaria.academic_years'::regclass
           AND tgname = 'trg_audit_academic_years'
           AND NOT tgisinternal
           AND tgenabled <> 'D'
    ) THEN
        v_missing := v_missing || E'\n  - falta trigger activo trg_audit_academic_years';
    END IF;

    IF v_missing <> '' THEN
        RAISE EXCEPTION 'CONTRATO ROTO Secretaria<-MW Panel:%', v_missing;
    END IF;

    RAISE NOTICE 'Contrato Secretaria<-MW Panel OK (superficie intacta)';
END $$;
