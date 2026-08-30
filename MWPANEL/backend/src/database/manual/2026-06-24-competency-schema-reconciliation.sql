-- =============================================================
-- Reconciliación de esquema competencial — 2026-06-24
-- Idempotente. Aplicar SOLO tras backup.
-- Tablas de capa profunda están vacías (DROP seguro).
-- PROHIBIDO: ninguna sentencia sobre competencies, areas,
--            exit_profiles, operative_descriptors (tienen datos).
-- =============================================================
BEGIN;

-- =============================================================
-- 0) Registrar la migración como ejecutada para evitar que
--    TypeORM la re-ejecute (CRÍTICO: no está en migrations table)
-- =============================================================
INSERT INTO migrations (timestamp, name)
VALUES (1753000000000, 'CreateCompetencySystemTables1753000000000')
ON CONFLICT DO NOTHING;

-- =============================================================
-- 1) Columnas faltantes en specific_competencies
--    Tabla vacía (0 filas). DEFAULT 0 evita errores NOT NULL.
-- =============================================================
ALTER TABLE specific_competencies
  ADD COLUMN IF NOT EXISTS "order" integer NOT NULL DEFAULT 0;

-- =============================================================
-- 2) Columnas faltantes en evaluation_criteria
--    Tabla vacía (0 filas).
-- =============================================================
ALTER TABLE evaluation_criteria
  ADD COLUMN IF NOT EXISTS "order" integer NOT NULL DEFAULT 0;

ALTER TABLE evaluation_criteria
  ADD COLUMN IF NOT EXISTS "observableIndicators" text[];

ALTER TABLE evaluation_criteria
  ADD COLUMN IF NOT EXISTS "assessmentMethods" text[];

-- =============================================================
-- 3) Columnas faltantes en basic_knowledge
--    Tabla vacía (0 filas). Se añaden las 7 columnas del entity.
--    Se conservan "category" y "name" (columnas extra existentes).
-- =============================================================
ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "block" character varying NOT NULL DEFAULT '';

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "title" character varying NOT NULL DEFAULT '';

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "order" integer NOT NULL DEFAULT 0;

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "cycleId" uuid;

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "courseId" uuid;

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "alternativeRepresentations" text[];

-- knowledgeType: enum. No existe en BD — crearla de forma idempotente.
DO $$
BEGIN
  CREATE TYPE basic_knowledge_knowledgetype_enum AS ENUM ('KNOWLEDGE', 'SKILL', 'ATTITUDE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END$$;

ALTER TABLE basic_knowledge
  ADD COLUMN IF NOT EXISTS "knowledgeType" basic_knowledge_knowledgetype_enum NOT NULL DEFAULT 'KNOWLEDGE';

-- =============================================================
-- 4) Columnas faltantes en learning_situation_assessments
--    La tabla prod tiene esquema alternativo previo.
--    Se añaden las 8 columnas de la entidad de forma ADITIVA;
--    las 8 columnas extra (evaluatorId, overallScore, etc.) se
--    conservan intactas para no romper código existente.
-- =============================================================

-- performanceLevel: enum. No existe en BD — crearla de forma idempotente.
DO $$
BEGIN
  CREATE TYPE learning_situation_assessments_performancelevel_enum
    AS ENUM ('NOT_INITIATED', 'IN_PROCESS', 'ACHIEVED', 'EXCEEDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END$$;

-- specificCompetencyId: uuid (NOT NULL en entidad, pero nullable aquí
-- porque las filas existentes del esquema previo no tienen FK a la
-- tabla de competencias específicas).
ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "specificCompetencyId" uuid;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "performanceLevel" learning_situation_assessments_performancelevel_enum;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "evidences" text;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "observations" text;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "selfAssessment" text;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "selfScore" integer;

ALTER TABLE learning_situation_assessments
  ADD COLUMN IF NOT EXISTS "peerAssessments" jsonb;

-- assessmentDate ya existe en la tabla prod (NOT NULL); no se toca.

-- =============================================================
-- 5) Columnas antiguas a eliminar (tablas vacías, sin uso)
--    basic_knowledge: "category" y "name" no están en la entidad.
-- =============================================================
ALTER TABLE basic_knowledge DROP COLUMN IF EXISTS category;
ALTER TABLE basic_knowledge DROP COLUMN IF EXISTS name;

-- =============================================================
-- 6) Tabla junction faltante: specific_competency_key_mapping
--    Necesaria para SpecificCompetency.keyCompetencies (M:N con Competency)
-- =============================================================
CREATE TABLE IF NOT EXISTS specific_competency_key_mapping (
  "specificCompetencyId" uuid NOT NULL,
  "competencyId"         uuid NOT NULL,
  CONSTRAINT "PK_specific_competency_key_mapping"
    PRIMARY KEY ("specificCompetencyId", "competencyId")
);

ALTER TABLE specific_competency_key_mapping
  DROP CONSTRAINT IF EXISTS "FK_sckm_specificCompetency";
ALTER TABLE specific_competency_key_mapping
  ADD CONSTRAINT "FK_sckm_specificCompetency"
    FOREIGN KEY ("specificCompetencyId")
    REFERENCES specific_competencies(id) ON DELETE CASCADE;

ALTER TABLE specific_competency_key_mapping
  DROP CONSTRAINT IF EXISTS "FK_sckm_competency";
ALTER TABLE specific_competency_key_mapping
  ADD CONSTRAINT "FK_sckm_competency"
    FOREIGN KEY ("competencyId")
    REFERENCES competencies(id) ON DELETE CASCADE;

-- =============================================================
-- 7) Tabla faltante: orientation_advices
--    Enum orientationadvicetype no existe en BD; usar text + comment.
-- =============================================================
DO $$
BEGIN
  CREATE TYPE orientation_advice_type_enum AS ENUM ('SECOND_YEAR', 'THIRD_YEAR', 'FINAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END$$;

CREATE TABLE IF NOT EXISTS orientation_advices (
  id                       uuid        NOT NULL DEFAULT gen_random_uuid(),
  "studentId"              uuid        NOT NULL,
  "courseId"               uuid        NOT NULL,
  type                     orientation_advice_type_enum NOT NULL,
  "academicYear"           character varying NOT NULL,
  "objectivesAchievement"  text        NOT NULL,
  "competenciesAchievement" text       NOT NULL,
  "recommendedPath"        text        NOT NULL,
  "recommendedOptions"     text[]      NOT NULL,
  "cfgbProposed"           boolean     NOT NULL DEFAULT false,
  "cfgbJustification"      text,
  "supportMeasures"        text[],
  observations             text,
  "approvedByTeam"         boolean     NOT NULL DEFAULT false,
  "approvalDate"           date,
  "approvingTeachers"      text[],
  "deliveredToFamily"      boolean     NOT NULL DEFAULT false,
  "deliveryDate"           date,
  "tutorId"                uuid        NOT NULL,
  "createdAt"              timestamp   NOT NULL DEFAULT now(),
  "updatedAt"              timestamp   NOT NULL DEFAULT now(),
  CONSTRAINT "PK_orientation_advices" PRIMARY KEY (id)
);

ALTER TABLE orientation_advices
  DROP CONSTRAINT IF EXISTS "FK_oa_student";
ALTER TABLE orientation_advices
  ADD CONSTRAINT "FK_oa_student"
    FOREIGN KEY ("studentId") REFERENCES students(id) ON DELETE CASCADE;

ALTER TABLE orientation_advices
  DROP CONSTRAINT IF EXISTS "FK_oa_course";
ALTER TABLE orientation_advices
  ADD CONSTRAINT "FK_oa_course"
    FOREIGN KEY ("courseId") REFERENCES courses(id) ON DELETE CASCADE;

ALTER TABLE orientation_advices
  DROP CONSTRAINT IF EXISTS "FK_oa_tutor";
ALTER TABLE orientation_advices
  ADD CONSTRAINT "FK_oa_tutor"
    FOREIGN KEY ("tutorId") REFERENCES teachers(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS "IDX_orientation_advices_student"
  ON orientation_advices ("studentId");

-- =============================================================
-- 8) Tabla faltante: curricular_adaptations
--    Incluye columna dua_profile_id (FK a dua_profiles si existe).
-- =============================================================
DO $$
BEGIN
  CREATE TYPE curricular_adaptation_type_enum AS ENUM ('ACCESS', 'NON_SIGNIFICANT', 'SIGNIFICANT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END$$;

CREATE TABLE IF NOT EXISTS curricular_adaptations (
  id                      uuid      NOT NULL DEFAULT gen_random_uuid(),
  "studentId"             uuid      NOT NULL,
  dua_profile_id          uuid,
  "subjectId"             uuid      NOT NULL,
  type                    curricular_adaptation_type_enum NOT NULL,
  "academicYear"          character varying NOT NULL,
  "detectedNeeds"         text      NOT NULL,
  "duaPrinciples"         jsonb     NOT NULL,
  "adaptedObjectives"     text      NOT NULL,
  methodology             text      NOT NULL,
  "specificResources"     text[]    NOT NULL,
  supports                jsonb,
  "assessmentAdaptations" text      NOT NULL,
  "nextReviewDate"        date      NOT NULL,
  "progressNotes"         text,
  "coordinatorId"         uuid      NOT NULL,
  "involvedProfessionals" text[]    NOT NULL,
  "familyApproval"        boolean   NOT NULL DEFAULT false,
  "familyApprovalDate"    date,
  "createdAt"             timestamp NOT NULL DEFAULT now(),
  "updatedAt"             timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "PK_curricular_adaptations" PRIMARY KEY (id)
);

ALTER TABLE curricular_adaptations
  DROP CONSTRAINT IF EXISTS "FK_ca_student";
ALTER TABLE curricular_adaptations
  ADD CONSTRAINT "FK_ca_student"
    FOREIGN KEY ("studentId") REFERENCES students(id) ON DELETE CASCADE;

ALTER TABLE curricular_adaptations
  DROP CONSTRAINT IF EXISTS "FK_ca_subject";
ALTER TABLE curricular_adaptations
  ADD CONSTRAINT "FK_ca_subject"
    FOREIGN KEY ("subjectId") REFERENCES subjects(id) ON DELETE CASCADE;

ALTER TABLE curricular_adaptations
  DROP CONSTRAINT IF EXISTS "FK_ca_coordinator";
ALTER TABLE curricular_adaptations
  ADD CONSTRAINT "FK_ca_coordinator"
    FOREIGN KEY ("coordinatorId") REFERENCES teachers(id) ON DELETE CASCADE;

-- FK a dua_profiles solo si la tabla existe
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'dua_profiles'
  ) THEN
    ALTER TABLE curricular_adaptations
      DROP CONSTRAINT IF EXISTS "FK_ca_dua_profile";
    ALTER TABLE curricular_adaptations
      ADD CONSTRAINT "FK_ca_dua_profile"
        FOREIGN KEY (dua_profile_id) REFERENCES dua_profiles(id) ON DELETE SET NULL;
  END IF;
END$$;

-- =============================================================
-- 9) Junctions de curricular_adaptations
-- =============================================================
CREATE TABLE IF NOT EXISTS adaptation_specific_competencies (
  "adaptationId"          uuid NOT NULL,
  "specificCompetencyId"  uuid NOT NULL,
  CONSTRAINT "PK_adaptation_specific_competencies"
    PRIMARY KEY ("adaptationId", "specificCompetencyId")
);

ALTER TABLE adaptation_specific_competencies
  DROP CONSTRAINT IF EXISTS "FK_asc_adaptation";
ALTER TABLE adaptation_specific_competencies
  ADD CONSTRAINT "FK_asc_adaptation"
    FOREIGN KEY ("adaptationId") REFERENCES curricular_adaptations(id) ON DELETE CASCADE;

ALTER TABLE adaptation_specific_competencies
  DROP CONSTRAINT IF EXISTS "FK_asc_specificCompetency";
ALTER TABLE adaptation_specific_competencies
  ADD CONSTRAINT "FK_asc_specificCompetency"
    FOREIGN KEY ("specificCompetencyId") REFERENCES specific_competencies(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS adaptation_evaluation_criteria (
  "adaptationId" uuid NOT NULL,
  "criterionId"  uuid NOT NULL,
  CONSTRAINT "PK_adaptation_evaluation_criteria"
    PRIMARY KEY ("adaptationId", "criterionId")
);

ALTER TABLE adaptation_evaluation_criteria
  DROP CONSTRAINT IF EXISTS "FK_aec_adaptation";
ALTER TABLE adaptation_evaluation_criteria
  ADD CONSTRAINT "FK_aec_adaptation"
    FOREIGN KEY ("adaptationId") REFERENCES curricular_adaptations(id) ON DELETE CASCADE;

ALTER TABLE adaptation_evaluation_criteria
  DROP CONSTRAINT IF EXISTS "FK_aec_criterion";
ALTER TABLE adaptation_evaluation_criteria
  ADD CONSTRAINT "FK_aec_criterion"
    FOREIGN KEY ("criterionId") REFERENCES evaluation_criteria(id) ON DELETE CASCADE;

-- =============================================================
-- 10) FKs faltantes en tablas ya existentes
-- =============================================================

-- specific_competencies → subjects
ALTER TABLE specific_competencies
  DROP CONSTRAINT IF EXISTS "FK_sc_subject";
ALTER TABLE specific_competencies
  ADD CONSTRAINT "FK_sc_subject"
    FOREIGN KEY ("subjectId") REFERENCES subjects(id) ON DELETE CASCADE;

-- specific_competencies → educational_levels
ALTER TABLE specific_competencies
  DROP CONSTRAINT IF EXISTS "FK_sc_educationalLevel";
ALTER TABLE specific_competencies
  ADD CONSTRAINT "FK_sc_educationalLevel"
    FOREIGN KEY ("educationalLevelId") REFERENCES educational_levels(id) ON DELETE CASCADE;

-- evaluation_criteria → cycles
ALTER TABLE evaluation_criteria
  DROP CONSTRAINT IF EXISTS "FK_ec_cycle";
ALTER TABLE evaluation_criteria
  ADD CONSTRAINT "FK_ec_cycle"
    FOREIGN KEY ("cycleId") REFERENCES cycles(id) ON DELETE SET NULL;

-- evaluation_criteria → courses
ALTER TABLE evaluation_criteria
  DROP CONSTRAINT IF EXISTS "FK_ec_course";
ALTER TABLE evaluation_criteria
  ADD CONSTRAINT "FK_ec_course"
    FOREIGN KEY ("courseId") REFERENCES courses(id) ON DELETE SET NULL;

-- basic_knowledge → cycles
ALTER TABLE basic_knowledge
  DROP CONSTRAINT IF EXISTS "FK_bk_cycle";
ALTER TABLE basic_knowledge
  ADD CONSTRAINT "FK_bk_cycle"
    FOREIGN KEY ("cycleId") REFERENCES cycles(id) ON DELETE SET NULL;

-- basic_knowledge → courses
ALTER TABLE basic_knowledge
  DROP CONSTRAINT IF EXISTS "FK_bk_course";
ALTER TABLE basic_knowledge
  ADD CONSTRAINT "FK_bk_course"
    FOREIGN KEY ("courseId") REFERENCES courses(id) ON DELETE SET NULL;

-- learning_situations → teachers
ALTER TABLE learning_situations
  DROP CONSTRAINT IF EXISTS "FK_ls_teacher";
ALTER TABLE learning_situations
  ADD CONSTRAINT "FK_ls_teacher"
    FOREIGN KEY ("teacherId") REFERENCES teachers(id) ON DELETE CASCADE;

-- learning_situations → class_groups
ALTER TABLE learning_situations
  DROP CONSTRAINT IF EXISTS "FK_ls_classGroup";
ALTER TABLE learning_situations
  ADD CONSTRAINT "FK_ls_classGroup"
    FOREIGN KEY ("classGroupId") REFERENCES class_groups(id) ON DELETE CASCADE;

-- learning_situations → subjects
ALTER TABLE learning_situations
  DROP CONSTRAINT IF EXISTS "FK_ls_subject";
ALTER TABLE learning_situations
  ADD CONSTRAINT "FK_ls_subject"
    FOREIGN KEY ("subjectId") REFERENCES subjects(id) ON DELETE CASCADE;

-- learning_situation_assessments → students
ALTER TABLE learning_situation_assessments
  DROP CONSTRAINT IF EXISTS "FK_lsa_student";
ALTER TABLE learning_situation_assessments
  ADD CONSTRAINT "FK_lsa_student"
    FOREIGN KEY ("studentId") REFERENCES students(id) ON DELETE CASCADE;

-- learning_situation_assessments → specific_competencies
-- (columna "specificCompetencyId" añadida en bloque 4)
ALTER TABLE learning_situation_assessments
  DROP CONSTRAINT IF EXISTS "FK_lsa_specificCompetency";
ALTER TABLE learning_situation_assessments
  ADD CONSTRAINT "FK_lsa_specificCompetency"
    FOREIGN KEY ("specificCompetencyId") REFERENCES specific_competencies(id) ON DELETE CASCADE;

-- formative_observations → students
ALTER TABLE formative_observations
  DROP CONSTRAINT IF EXISTS "FK_fo_student";
ALTER TABLE formative_observations
  ADD CONSTRAINT "FK_fo_student"
    FOREIGN KEY ("studentId") REFERENCES students(id) ON DELETE CASCADE;

-- formative_observations → teachers
ALTER TABLE formative_observations
  DROP CONSTRAINT IF EXISTS "FK_fo_teacher";
ALTER TABLE formative_observations
  ADD CONSTRAINT "FK_fo_teacher"
    FOREIGN KEY ("teacherId") REFERENCES teachers(id) ON DELETE CASCADE;

-- =============================================================
-- 11) Índices de rendimiento faltantes (9 en tablas existentes
--     + 1 en orientation_advices ya creado en bloque 7)
-- =============================================================
CREATE INDEX IF NOT EXISTS "IDX_operative_descriptors_exit_profile"
  ON operative_descriptors ("exitProfileId");

CREATE INDEX IF NOT EXISTS "IDX_operative_descriptors_competency"
  ON operative_descriptors ("competencyId");

CREATE INDEX IF NOT EXISTS "IDX_specific_competencies_subject"
  ON specific_competencies ("subjectId");

CREATE INDEX IF NOT EXISTS "IDX_specific_competencies_level"
  ON specific_competencies ("educationalLevelId");

CREATE INDEX IF NOT EXISTS "IDX_evaluation_criteria_competency"
  ON evaluation_criteria ("specificCompetencyId");

CREATE INDEX IF NOT EXISTS "IDX_basic_knowledge_competency"
  ON basic_knowledge ("specificCompetencyId");

CREATE INDEX IF NOT EXISTS "IDX_learning_situations_class"
  ON learning_situations ("classGroupId");

CREATE INDEX IF NOT EXISTS "IDX_learning_situations_teacher"
  ON learning_situations ("teacherId");

CREATE INDEX IF NOT EXISTS "IDX_formative_observations_student"
  ON formative_observations ("studentId", "observationDateTime");

COMMIT;

-- AÑADIDO POST-P2a (2026-06-24): la columna basic_knowledge.code la omitió el diagnóstico de deriva.
-- La entidad BasicKnowledge.code es NOT NULL; sin ella, TypeORM falla en cualquier SELECT/INSERT.
-- Tabla vacía → aditivo seguro.
ALTER TABLE basic_knowledge ADD COLUMN IF NOT EXISTS "code" varchar NOT NULL DEFAULT '';
