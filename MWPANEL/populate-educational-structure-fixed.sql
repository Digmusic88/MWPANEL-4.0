-- MW Panel 2.0 - Spanish Educational System Structure (FIXED UUIDs)
-- Date: 2025-07-06
-- Purpose: Create complete educational hierarchy for Spanish schools

-- =================================
-- 1. EDUCATIONAL LEVELS
-- =================================

INSERT INTO educational_levels (id, name, code, description) VALUES
(
  '11111111-1111-1111-1111-111111111111',
  'Educación Infantil',
  'INFANTIL',
  'Educación Infantil (3-6 años) - Primer ciclo de la educación básica'
),
(
  '22222222-2222-2222-2222-222222222222',
  'Educación Primaria',
  'PRIMARIA',
  'Educación Primaria (6-12 años) - Segundo ciclo de la educación básica'
),
(
  '33333333-3333-3333-3333-333333333333',
  'Educación Secundaria Obligatoria',
  'SECUNDARIA',
  'ESO (12-16 años) - Educación Secundaria Obligatoria'
);

-- =================================
-- 2. CYCLES (Ciclos)
-- =================================

-- INFANTIL Cycles
INSERT INTO cycles (id, name, "order", "educationalLevelId") VALUES
(
  '11111111-1111-1111-2222-111111111111',
  'Segundo Ciclo de Infantil',
  1,
  '11111111-1111-1111-1111-111111111111'
);

-- PRIMARIA Cycles  
INSERT INTO cycles (id, name, "order", "educationalLevelId") VALUES
(
  '22222222-2222-2222-2222-111111111111',
  'Primer Ciclo de Primaria',
  1,
  '22222222-2222-2222-2222-222222222222'
),
(
  '22222222-2222-2222-2222-222222222223',
  'Segundo Ciclo de Primaria',
  2,
  '22222222-2222-2222-2222-222222222222'
),
(
  '22222222-2222-2222-2222-333333333333',
  'Tercer Ciclo de Primaria',
  3,
  '22222222-2222-2222-2222-222222222222'
);

-- SECUNDARIA Cycles
INSERT INTO cycles (id, name, "order", "educationalLevelId") VALUES
(
  '33333333-3333-3333-3333-111111111111',
  'Primer Ciclo de ESO',
  1,
  '33333333-3333-3333-3333-333333333333'
),
(
  '33333333-3333-3333-3333-222222222222',
  'Segundo Ciclo de ESO',
  2,
  '33333333-3333-3333-3333-333333333333'
);

-- =================================
-- 3. COURSES (Cursos)
-- =================================

-- INFANTIL Courses
INSERT INTO courses (id, name, "order", "academicYear", "cycleId") VALUES
(
  '11111111-1111-3333-1111-111111111111',
  'Infantil 3 años',
  1,
  '2024-2025',
  '11111111-1111-1111-2222-111111111111'
),
(
  '11111111-1111-4444-1111-111111111111',
  'Infantil 4 años',
  2,
  '2024-2025',
  '11111111-1111-1111-2222-111111111111'
),
(
  '11111111-1111-5555-1111-111111111111',
  'Infantil 5 años',
  3,
  '2024-2025',
  '11111111-1111-1111-2222-111111111111'
);

-- PRIMARIA Courses
INSERT INTO courses (id, name, "order", "academicYear", "cycleId") VALUES
(
  '22222222-2222-1111-2222-222222222222',
  '1º Primaria',
  1,
  '2024-2025',
  '22222222-2222-2222-2222-111111111111'
),
(
  '22222222-2222-2222-2222-222222222223',
  '2º Primaria',
  2,
  '2024-2025',
  '22222222-2222-2222-2222-111111111111'
),
(
  '22222222-2222-3333-2222-222222222222',
  '3º Primaria',
  3,
  '2024-2025',
  '22222222-2222-2222-2222-222222222223'
),
(
  '22222222-2222-4444-2222-222222222222',
  '4º Primaria',
  4,
  '2024-2025',
  '22222222-2222-2222-2222-222222222223'
),
(
  '22222222-2222-5555-2222-222222222222',
  '5º Primaria',
  5,
  '2024-2025',
  '22222222-2222-2222-2222-333333333333'
),
(
  '22222222-2222-6666-2222-222222222222',
  '6º Primaria',
  6,
  '2024-2025',
  '22222222-2222-2222-2222-333333333333'
);

-- SECUNDARIA Courses
INSERT INTO courses (id, name, "order", "academicYear", "cycleId") VALUES
(
  '33333333-3333-1111-3333-333333333333',
  '1º ESO',
  1,
  '2024-2025',
  '33333333-3333-3333-3333-111111111111'
),
(
  '33333333-3333-2222-3333-333333333333',
  '2º ESO',
  2,
  '2024-2025',
  '33333333-3333-3333-3333-111111111111'
),
(
  '33333333-3333-3333-3333-333333333334',
  '3º ESO',
  3,
  '2024-2025',
  '33333333-3333-3333-3333-222222222222'
),
(
  '33333333-3333-4444-3333-333333333333',
  '4º ESO',
  4,
  '2024-2025',
  '33333333-3333-3333-3333-222222222222'
);

-- =================================
-- 4. SUBJECTS (Asignaturas) - SAMPLE SUBSET
-- =================================

-- INFANTIL Subjects (3 per course)
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcde1',
  'Crecimiento en Armonía',
  'INF3_ARMON',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-3333-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcde2',
  'Descubrimiento y Exploración del Entorno',
  'INF3_ENTORNO',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-3333-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcde3',
  'Comunicación y Representación de la Realidad',
  'INF3_COMUNI',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-3333-1111-111111111111'
);

-- PRIMARIA Subjects (6 per course) - Sample for 1º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcde4',
  'Lengua Castellana y Literatura',
  'PRI1_LENGUA',
  6,
  'Comunicación oral y escrita',
  '22222222-2222-1111-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcde5',
  'Matemáticas',
  'PRI1_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-1111-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcde6',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI1_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-1111-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcde7',
  'Educación Artística',
  'PRI1_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-1111-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcde8',
  'Educación Física',
  'PRI1_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-1111-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcde9',
  'Religión/Valores Cívicos y Éticos',
  'PRI1_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-1111-2222-222222222222'
);

-- SECUNDARIA Subjects (8 per course) - Sample for 1º ESO
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd10',
  'Lengua Castellana y Literatura',
  'ESO1_LENGUA',
  4,
  'Literatura y expresión escrita',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd11',
  'Matemáticas',
  'ESO1_MATE',
  4,
  'Álgebra y geometría básica',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd12',
  'Lengua Extranjera (Inglés)',
  'ESO1_ING',
  4,
  'Inglés nivel intermedio',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd13',
  'Geografía e Historia',
  'ESO1_GH',
  3,
  'Historia antigua y geografía física',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd14',
  'Biología, Geología y Ciencias Ambientales',
  'ESO1_BIOL',
  3,
  'Ciencias naturales aplicadas',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd15',
  'Educación Física',
  'ESO1_EF',
  2,
  'Deporte y condición física',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd16',
  'Música',
  'ESO1_MUS',
  2,
  'Educación musical',
  '33333333-3333-1111-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd17',
  'Tecnología y Digitalización',
  'ESO1_TEC',
  3,
  'Tecnología e informática',
  '33333333-3333-1111-3333-333333333333'
);

-- =================================
-- 5. CLASS GROUPS (Grupos de Clase)
-- =================================

-- INFANTIL Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  '12345678-1234-1234-1234-123456789ab1',
  'Infantil 3 años A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab2',
  'Infantil 4 años A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab3',
  'Infantil 5 años A',
  'A',
  NULL,
  NULL
);

-- PRIMARIA Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  '12345678-1234-1234-1234-123456789ab4',
  '1º Primaria A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab5',
  '2º Primaria A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab6',
  '3º Primaria A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab7',
  '4º Primaria A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab8',
  '5º Primaria A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789ab9',
  '6º Primaria A',
  'A',
  NULL,
  NULL
);

-- SECUNDARIA Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  '12345678-1234-1234-1234-123456789a10',
  '1º ESO A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789a11',
  '2º ESO A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789a12',
  '3º ESO A',
  'A',
  NULL,
  NULL
),
(
  '12345678-1234-1234-1234-123456789a13',
  '4º ESO A',
  'A',
  NULL,
  NULL
);

-- =================================
-- 6. CLASS GROUP COURSES RELATIONSHIP
-- =================================

-- Link class groups with their corresponding courses
INSERT INTO class_group_courses ("classGroupId", "courseId") VALUES
-- Infantil
(
  '12345678-1234-1234-1234-123456789ab1',
  '11111111-1111-3333-1111-111111111111'
),
(
  '12345678-1234-1234-1234-123456789ab2',
  '11111111-1111-4444-1111-111111111111'
),
(
  '12345678-1234-1234-1234-123456789ab3',
  '11111111-1111-5555-1111-111111111111'
),

-- Primaria
(
  '12345678-1234-1234-1234-123456789ab4',
  '22222222-2222-1111-2222-222222222222'
),
(
  '12345678-1234-1234-1234-123456789ab5',
  '22222222-2222-2222-2222-222222222223'
),
(
  '12345678-1234-1234-1234-123456789ab6',
  '22222222-2222-3333-2222-222222222222'
),
(
  '12345678-1234-1234-1234-123456789ab7',
  '22222222-2222-4444-2222-222222222222'
),
(
  '12345678-1234-1234-1234-123456789ab8',
  '22222222-2222-5555-2222-222222222222'
),
(
  '12345678-1234-1234-1234-123456789ab9',
  '22222222-2222-6666-2222-222222222222'
),

-- Secundaria
(
  '12345678-1234-1234-1234-123456789a10',
  '33333333-3333-1111-3333-333333333333'
),
(
  '12345678-1234-1234-1234-123456789a11',
  '33333333-3333-2222-3333-333333333333'
),
(
  '12345678-1234-1234-1234-123456789a12',
  '33333333-3333-3333-3333-333333333334'
),
(
  '12345678-1234-1234-1234-123456789a13',
  '33333333-3333-4444-3333-333333333333'
);

-- =================================
-- SUMMARY REPORT (SAMPLE DATA)
-- =================================
-- This script creates a basic Spanish educational system structure:
--
-- ✅ Educational Levels: 3 (Infantil, Primaria, Secundaria)
-- ✅ Cycles: 6 total (1 Infantil, 3 Primaria, 2 Secundaria)
-- ✅ Courses: 13 total (3 Infantil, 6 Primaria, 4 Secundaria)
-- ✅ Subjects: 17 total (3 Infantil, 6 Primaria 1º, 8 ESO 1º)
-- ✅ Class Groups: 13 groups (3 Infantil, 6 Primaria, 4 Secundaria)
-- ✅ Relationships: All foreign keys properly configured
--
-- NOTE: This is SAMPLE DATA for immediate functionality.
-- Additional subjects can be added for remaining courses as needed.
-- Academic Year 2024-2025
-- Following Spanish Educational System (LOMLOE)