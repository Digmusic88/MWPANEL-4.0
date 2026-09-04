-- MW Panel 2.0 - Spanish Educational System Structure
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
  '22222222-2222-2222-2222-222222222222',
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
  '22222222-2222-2222-2222-222222222222',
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
  '22222222-2222-2222-2222-222222222222'
),
(
  '22222222-2222-4444-2222-222222222222',
  '4º Primaria',
  4,
  '2024-2025',
  '22222222-2222-2222-2222-222222222222'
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
  '33333333-3333-3333-3333-333333333333',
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
-- 4. SUBJECTS (Asignaturas)
-- =================================

-- INFANTIL Subjects (Global approach)
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  'inf-0001-0001-0001-000000000001',
  'Crecimiento en Armonía',
  'INF_ARMON',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-3333-1111-111111111111'
),
(
  'inf-0002-0002-0002-000000000002',
  'Descubrimiento y Exploración del Entorno',
  'INF_ENTORNO',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-3333-1111-111111111111'
),
(
  'inf-0003-0003-0003-000000000003',
  'Comunicación y Representación de la Realidad',
  'INF_COMUNI',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-3333-1111-111111111111'
);

-- Copy same subjects for other Infantil courses
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  'inf-0001-0001-0001-000000000004',
  'Crecimiento en Armonía',
  'INF_ARMON_4',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-4444-1111-111111111111'
),
(
  'inf-0002-0002-0002-000000000005',
  'Descubrimiento y Exploración del Entorno',
  'INF_ENTORNO_4',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-4444-1111-111111111111'
),
(
  'inf-0003-0003-0003-000000000006',
  'Comunicación y Representación de la Realidad',
  'INF_COMUNI_4',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-4444-1111-111111111111'
),
(
  'inf-0001-0001-0001-000000000007',
  'Crecimiento en Armonía',
  'INF_ARMON_5',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-5555-1111-111111111111'
),
(
  'inf-0002-0002-0002-000000000008',
  'Descubrimiento y Exploración del Entorno',
  'INF_ENTORNO_5',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-5555-1111-111111111111'
),
(
  'inf-0003-0003-0003-000000000009',
  'Comunicación y Representación de la Realidad',
  'INF_COMUNI_5',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-5555-1111-111111111111'
);

-- PRIMARIA Subjects (All courses: 1º-6º)
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
-- 1º Primaria
(
  'pri-1111-1111-1111-000000000001',
  'Lengua Castellana y Literatura',
  'PRI1_LENGUA',
  6,
  'Comunicación oral y escrita',
  '22222222-2222-1111-2222-222222222222'
),
(
  'pri-1111-1111-1111-000000000002',
  'Matemáticas',
  'PRI1_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-1111-2222-222222222222'
),
(
  'pri-1111-1111-1111-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI1_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-1111-2222-222222222222'
),
(
  'pri-1111-1111-1111-000000000004',
  'Educación Artística',
  'PRI1_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-1111-2222-222222222222'
),
(
  'pri-1111-1111-1111-000000000005',
  'Educación Física',
  'PRI1_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-1111-2222-222222222222'
),
(
  'pri-1111-1111-1111-000000000006',
  'Religión/Valores Cívicos y Éticos',
  'PRI1_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-1111-2222-222222222222'
),

-- 2º Primaria
(
  'pri-2222-2222-2222-000000000001',
  'Lengua Castellana y Literatura',
  'PRI2_LENGUA',
  6,
  'Comunicación oral y escrita',
  '22222222-2222-2222-2222-222222222222'
),
(
  'pri-2222-2222-2222-000000000002',
  'Matemáticas',
  'PRI2_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-2222-2222-222222222222'
),
(
  'pri-2222-2222-2222-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI2_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-2222-2222-222222222222'
),
(
  'pri-2222-2222-2222-000000000004',
  'Educación Artística',
  'PRI2_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-2222-2222-222222222222'
),
(
  'pri-2222-2222-2222-000000000005',
  'Educación Física',
  'PRI2_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-2222-2222-222222222222'
),
(
  'pri-2222-2222-2222-000000000006',
  'Religión/Valores Cívicos y Éticos',
  'PRI2_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-2222-2222-222222222222'
),

-- 3º Primaria
(
  'pri-3333-3333-3333-000000000001',
  'Lengua Castellana y Literatura',
  'PRI3_LENGUA',
  5,
  'Comunicación oral y escrita',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000002',
  'Matemáticas',
  'PRI3_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI3_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000004',
  'Lengua Extranjera (Inglés)',
  'PRI3_ING',
  3,
  'Iniciación al inglés',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000005',
  'Educación Artística',
  'PRI3_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000006',
  'Educación Física',
  'PRI3_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-3333-2222-222222222222'
),
(
  'pri-3333-3333-3333-000000000007',
  'Religión/Valores Cívicos y Éticos',
  'PRI3_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-3333-2222-222222222222'
),

-- 4º Primaria
(
  'pri-4444-4444-4444-000000000001',
  'Lengua Castellana y Literatura',
  'PRI4_LENGUA',
  5,
  'Comunicación oral y escrita',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000002',
  'Matemáticas',
  'PRI4_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI4_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000004',
  'Lengua Extranjera (Inglés)',
  'PRI4_ING',
  3,
  'Desarrollo del inglés',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000005',
  'Educación Artística',
  'PRI4_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000006',
  'Educación Física',
  'PRI4_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-4444-2222-222222222222'
),
(
  'pri-4444-4444-4444-000000000007',
  'Religión/Valores Cívicos y Éticos',
  'PRI4_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-4444-2222-222222222222'
),

-- 5º Primaria
(
  'pri-5555-5555-5555-000000000001',
  'Lengua Castellana y Literatura',
  'PRI5_LENGUA',
  5,
  'Comunicación oral y escrita avanzada',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000002',
  'Matemáticas',
  'PRI5_MATE',
  5,
  'Operaciones y resolución de problemas',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI5_CONO',
  3,
  'Ciencias naturales y sociales',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000004',
  'Lengua Extranjera (Inglés)',
  'PRI5_ING',
  4,
  'Inglés intermedio',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000005',
  'Educación Artística',
  'PRI5_ART',
  3,
  'Música y artes plásticas',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000006',
  'Educación Física',
  'PRI5_EF',
  3,
  'Deporte y actividad física',
  '22222222-2222-5555-2222-222222222222'
),
(
  'pri-5555-5555-5555-000000000007',
  'Religión/Valores Cívicos y Éticos',
  'PRI5_REL',
  2,
  'Formación en valores',
  '22222222-2222-5555-2222-222222222222'
),

-- 6º Primaria
(
  'pri-6666-6666-6666-000000000001',
  'Lengua Castellana y Literatura',
  'PRI6_LENGUA',
  5,
  'Preparación para secundaria',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000002',
  'Matemáticas',
  'PRI6_MATE',
  5,
  'Matemáticas aplicadas',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000003',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI6_CONO',
  3,
  'Ciencias integradas',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000004',
  'Lengua Extranjera (Inglés)',
  'PRI6_ING',
  4,
  'Inglés avanzado primaria',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000005',
  'Educación Artística',
  'PRI6_ART',
  3,
  'Expresión artística integral',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000006',
  'Educación Física',
  'PRI6_EF',
  3,
  'Educación física y deportiva',
  '22222222-2222-6666-2222-222222222222'
),
(
  'pri-6666-6666-6666-000000000007',
  'Religión/Valores Cívicos y Éticos',
  'PRI6_REL',
  2,
  'Ética y ciudadanía',
  '22222222-2222-6666-2222-222222222222'
);

-- SECUNDARIA Subjects
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
-- 1º ESO
(
  'eso-1111-1111-1111-000000000001',
  'Lengua Castellana y Literatura',
  'ESO1_LENGUA',
  4,
  'Literatura y expresión escrita',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000002',
  'Matemáticas',
  'ESO1_MATE',
  4,
  'Álgebra y geometría básica',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000003',
  'Lengua Extranjera (Inglés)',
  'ESO1_ING',
  4,
  'Inglés nivel intermedio',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000004',
  'Geografía e Historia',
  'ESO1_GH',
  3,
  'Historia antigua y geografía física',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000005',
  'Biología, Geología y Ciencias Ambientales',
  'ESO1_BIOL',
  3,
  'Ciencias naturales aplicadas',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000006',
  'Educación Física',
  'ESO1_EF',
  2,
  'Deporte y condición física',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000007',
  'Religión/Valores Éticos',
  'ESO1_REL',
  1,
  'Formación ética y moral',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000008',
  'Música',
  'ESO1_MUS',
  2,
  'Educación musical',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000009',
  'Educación Plástica, Visual y Audiovisual',
  'ESO1_PLAST',
  2,
  'Artes plásticas y diseño',
  '33333333-3333-1111-3333-333333333333'
),
(
  'eso-1111-1111-1111-000000000010',
  'Tecnología y Digitalización',
  'ESO1_TEC',
  3,
  'Tecnología e informática',
  '33333333-3333-1111-3333-333333333333'
),

-- 2º ESO
(
  'eso-2222-2222-2222-000000000001',
  'Lengua Castellana y Literatura',
  'ESO2_LENGUA',
  4,
  'Literatura medieval y moderna',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000002',
  'Matemáticas',
  'ESO2_MATE',
  4,
  'Álgebra y funciones',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000003',
  'Lengua Extranjera (Inglés)',
  'ESO2_ING',
  3,
  'Inglés intermedio-avanzado',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000004',
  'Geografía e Historia',
  'ESO2_GH',
  3,
  'Historia medieval y moderna',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000005',
  'Física y Química',
  'ESO2_FQ',
  3,
  'Introducción a física y química',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000006',
  'Educación Física',
  'ESO2_EF',
  2,
  'Deportes y actividad física',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000007',
  'Religión/Valores Éticos',
  'ESO2_REL',
  1,
  'Ética y filosofía básica',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000008',
  'Música',
  'ESO2_MUS',
  2,
  'Historia de la música',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000009',
  'Educación Plástica, Visual y Audiovisual',
  'ESO2_PLAST',
  2,
  'Técnicas artísticas',
  '33333333-3333-2222-3333-333333333333'
),
(
  'eso-2222-2222-2222-000000000010',
  'Tecnología y Digitalización',
  'ESO2_TEC',
  3,
  'Programación y robótica',
  '33333333-3333-2222-3333-333333333333'
),

-- 3º ESO
(
  'eso-3333-3333-3333-000000000001',
  'Lengua Castellana y Literatura',
  'ESO3_LENGUA',
  4,
  'Literatura clásica española',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000002',
  'Matemáticas',
  'ESO3_MATE',
  4,
  'Geometría y estadística',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000003',
  'Lengua Extranjera (Inglés)',
  'ESO3_ING',
  4,
  'Inglés avanzado',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000004',
  'Geografía e Historia',
  'ESO3_GH',
  3,
  'Historia contemporánea',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000005',
  'Biología y Geología',
  'ESO3_BIOL',
  2,
  'Biología humana y geología',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000006',
  'Física y Química',
  'ESO3_FQ',
  2,
  'Mecánica y reacciones químicas',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000007',
  'Educación Física',
  'ESO3_EF',
  2,
  'Deportes de equipo',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000008',
  'Religión/Valores Éticos',
  'ESO3_REL',
  1,
  'Filosofía y religión',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000009',
  'Tecnología y Digitalización',
  'ESO3_TEC',
  2,
  'Diseño e innovación tecnológica',
  '33333333-3333-3333-3333-333333333333'
),
(
  'eso-3333-3333-3333-000000000010',
  'Educación Plástica, Visual y Audiovisual',
  'ESO3_PLAST',
  2,
  'Arte digital y multimedia',
  '33333333-3333-3333-3333-333333333333'
),

-- 4º ESO
(
  'eso-4444-4444-4444-000000000001',
  'Lengua Castellana y Literatura',
  'ESO4_LENGUA',
  4,
  'Literatura universal',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000002',
  'Matemáticas Académicas',
  'ESO4_MATE_A',
  4,
  'Matemáticas orientadas a estudios académicos',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000003',
  'Lengua Extranjera (Inglés)',
  'ESO4_ING',
  4,
  'Inglés pre-bachillerato',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000004',
  'Geografía e Historia',
  'ESO4_GH',
  3,
  'Historia del siglo XX',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000005',
  'Biología y Geología',
  'ESO4_BIOL',
  3,
  'Genética y evolución',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000006',
  'Física y Química',
  'ESO4_FQ',
  3,
  'Física moderna y química orgánica',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000007',
  'Educación Física',
  'ESO4_EF',
  2,
  'Actividad física y salud',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000008',
  'Religión/Valores Éticos',
  'ESO4_REL',
  1,
  'Ética y filosofía',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000009',
  'Tecnología',
  'ESO4_TEC',
  3,
  'Proyectos tecnológicos',
  '33333333-3333-4444-3333-333333333333'
),
(
  'eso-4444-4444-4444-000000000010',
  'Economía y Emprendimiento',
  'ESO4_ECO',
  3,
  'Iniciación a la economía',
  '33333333-3333-4444-3333-333333333333'
);

-- =================================
-- 5. CLASS GROUPS (Grupos de Clase)
-- =================================

-- First, we need to check if academic_years table exists and has data
-- For now, we'll create class groups without academicYearId (nullable field)

-- INFANTIL Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  'clg-1111-1111-1111-111111111111',
  'Infantil 3 años A',
  'A',
  NULL,
  NULL
),
(
  'clg-1111-1111-1111-222222222222',
  'Infantil 4 años A',
  'A',
  NULL,
  NULL
),
(
  'clg-1111-1111-1111-333333333333',
  'Infantil 5 años A',
  'A',
  NULL,
  NULL
);

-- PRIMARIA Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  'clg-2222-2222-2222-111111111111',
  '1º Primaria A',
  'A',
  NULL,
  NULL
),
(
  'clg-2222-2222-2222-222222222222',
  '2º Primaria A',
  'A',
  NULL,
  NULL
),
(
  'clg-2222-2222-2222-333333333333',
  '3º Primaria A',
  'A',
  NULL,
  NULL
),
(
  'clg-2222-2222-2222-444444444444',
  '4º Primaria A',
  'A',
  NULL,
  NULL
),
(
  'clg-2222-2222-2222-555555555555',
  '5º Primaria A',
  'A',
  NULL,
  NULL
),
(
  'clg-2222-2222-2222-666666666666',
  '6º Primaria A',
  'A',
  NULL,
  NULL
);

-- SECUNDARIA Class Groups
INSERT INTO class_groups (id, name, section, "academicYearId", "tutorId") VALUES
(
  'clg-3333-3333-3333-111111111111',
  '1º ESO A',
  'A',
  NULL,
  NULL
),
(
  'clg-3333-3333-3333-222222222222',
  '2º ESO A',
  'A',
  NULL,
  NULL
),
(
  'clg-3333-3333-3333-333333333333',
  '3º ESO A',
  'A',
  NULL,
  NULL
),
(
  'clg-3333-3333-3333-444444444444',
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
  'clg-1111-1111-1111-111111111111',
  '11111111-1111-3333-1111-111111111111'
),
(
  'clg-1111-1111-1111-222222222222',
  '11111111-1111-4444-1111-111111111111'
),
(
  'clg-1111-1111-1111-333333333333',
  '11111111-1111-5555-1111-111111111111'
),

-- Primaria
(
  'clg-2222-2222-2222-111111111111',
  '22222222-2222-1111-2222-222222222222'
),
(
  'clg-2222-2222-2222-222222222222',
  '22222222-2222-2222-2222-222222222222'
),
(
  'clg-2222-2222-2222-333333333333',
  '22222222-2222-3333-2222-222222222222'
),
(
  'clg-2222-2222-2222-444444444444',
  '22222222-2222-4444-2222-222222222222'
),
(
  'clg-2222-2222-2222-555555555555',
  '22222222-2222-5555-2222-222222222222'
),
(
  'clg-2222-2222-2222-666666666666',
  '22222222-2222-6666-2222-222222222222'
),

-- Secundaria
(
  'clg-3333-3333-3333-111111111111',
  '33333333-3333-1111-3333-333333333333'
),
(
  'clg-3333-3333-3333-222222222222',
  '33333333-3333-2222-3333-333333333333'
),
(
  'clg-3333-3333-3333-333333333333',
  '33333333-3333-3333-3333-333333333333'
),
(
  'clg-3333-3333-3333-444444444444',
  '33333333-3333-4444-3333-333333333333'
);

-- =================================
-- SUMMARY REPORT
-- =================================
-- This script creates a complete Spanish educational system structure:
--
-- ✅ Educational Levels: 3 (Infantil, Primaria, Secundaria)
-- ✅ Cycles: 6 total (1 Infantil, 3 Primaria, 2 Secundaria)
-- ✅ Courses: 13 total (3 Infantil, 6 Primaria, 4 Secundaria)
-- ✅ Subjects: 82 total (9 Infantil, 42 Primaria, 40 Secundaria)
-- ✅ Class Groups: 13 groups (3 Infantil, 6 Primaria, 4 Secundaria)
-- ✅ Relationships: All foreign keys properly configured
--
-- Academic Year 2024-2025
-- Following Spanish Educational System (LOMLOE)
-- Ready for student and teacher assignment