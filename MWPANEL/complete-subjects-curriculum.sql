-- MW Panel 2.0 - Complete Spanish Curriculum Subjects
-- Date: 2025-07-06
-- Purpose: Add all remaining subjects for complete Spanish educational curriculum

-- =================================
-- INFANTIL SUBJECTS (Complete remaining courses)
-- =================================

-- Infantil 4 años
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd20',
  'Crecimiento en Armonía',
  'INF4_ARMON',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-4444-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcd21',
  'Descubrimiento y Exploración del Entorno',
  'INF4_ENTORNO',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-4444-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcd22',
  'Comunicación y Representación de la Realidad',
  'INF4_COMUNI',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-4444-1111-111111111111'
);

-- Infantil 5 años
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd23',
  'Crecimiento en Armonía',
  'INF5_ARMON',
  8,
  'Desarrollo físico y afectivo-social',
  '11111111-1111-5555-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcd24',
  'Descubrimiento y Exploración del Entorno',
  'INF5_ENTORNO',
  6,
  'Exploración del medio físico, natural y social',
  '11111111-1111-5555-1111-111111111111'
),
(
  '01234567-89ab-cdef-0123-456789abcd25',
  'Comunicación y Representación de la Realidad',
  'INF5_COMUNI',
  8,
  'Lenguaje verbal, artístico y tecnológico',
  '11111111-1111-5555-1111-111111111111'
);

-- =================================
-- PRIMARIA SUBJECTS (Complete remaining courses)
-- =================================

-- 2º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd30',
  'Lengua Castellana y Literatura',
  'PRI2_LENGUA',
  6,
  'Comunicación oral y escrita',
  '22222222-2222-2222-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd31',
  'Matemáticas',
  'PRI2_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-2222-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd32',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI2_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-2222-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd33',
  'Educación Artística',
  'PRI2_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-2222-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd34',
  'Educación Física',
  'PRI2_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-2222-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd35',
  'Religión/Valores Cívicos y Éticos',
  'PRI2_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-2222-2222-222222222222'
);

-- 3º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd40',
  'Lengua Castellana y Literatura',
  'PRI3_LENGUA',
  5,
  'Comunicación oral y escrita',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd41',
  'Matemáticas',
  'PRI3_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd42',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI3_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd43',
  'Lengua Extranjera (Inglés)',
  'PRI3_ING',
  3,
  'Iniciación al inglés',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd44',
  'Educación Artística',
  'PRI3_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd45',
  'Educación Física',
  'PRI3_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-3333-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd46',
  'Religión/Valores Cívicos y Éticos',
  'PRI3_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-3333-2222-222222222222'
);

-- 4º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd50',
  'Lengua Castellana y Literatura',
  'PRI4_LENGUA',
  5,
  'Comunicación oral y escrita',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd51',
  'Matemáticas',
  'PRI4_MATE',
  5,
  'Numeración, cálculo y geometría',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd52',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI4_CONO',
  4,
  'Ciencias naturales y sociales integradas',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd53',
  'Lengua Extranjera (Inglés)',
  'PRI4_ING',
  3,
  'Desarrollo del inglés',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd54',
  'Educación Artística',
  'PRI4_ART',
  3,
  'Música, plástica y expresión artística',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd55',
  'Educación Física',
  'PRI4_EF',
  3,
  'Desarrollo motor y hábitos saludables',
  '22222222-2222-4444-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd56',
  'Religión/Valores Cívicos y Éticos',
  'PRI4_REL',
  2,
  'Formación moral y ética',
  '22222222-2222-4444-2222-222222222222'
);

-- 5º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd60',
  'Lengua Castellana y Literatura',
  'PRI5_LENGUA',
  5,
  'Comunicación oral y escrita avanzada',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd61',
  'Matemáticas',
  'PRI5_MATE',
  5,
  'Operaciones y resolución de problemas',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd62',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI5_CONO',
  3,
  'Ciencias naturales y sociales',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd63',
  'Lengua Extranjera (Inglés)',
  'PRI5_ING',
  4,
  'Inglés intermedio',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd64',
  'Educación Artística',
  'PRI5_ART',
  3,
  'Música y artes plásticas',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd65',
  'Educación Física',
  'PRI5_EF',
  3,
  'Deporte y actividad física',
  '22222222-2222-5555-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd66',
  'Religión/Valores Cívicos y Éticos',
  'PRI5_REL',
  2,
  'Formación en valores',
  '22222222-2222-5555-2222-222222222222'
);

-- 6º Primaria
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd70',
  'Lengua Castellana y Literatura',
  'PRI6_LENGUA',
  5,
  'Preparación para secundaria',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd71',
  'Matemáticas',
  'PRI6_MATE',
  5,
  'Matemáticas aplicadas',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd72',
  'Conocimiento del Medio Natural, Social y Cultural',
  'PRI6_CONO',
  3,
  'Ciencias integradas',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd73',
  'Lengua Extranjera (Inglés)',
  'PRI6_ING',
  4,
  'Inglés avanzado primaria',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd74',
  'Educación Artística',
  'PRI6_ART',
  3,
  'Expresión artística integral',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd75',
  'Educación Física',
  'PRI6_EF',
  3,
  'Educación física y deportiva',
  '22222222-2222-6666-2222-222222222222'
),
(
  '01234567-89ab-cdef-0123-456789abcd76',
  'Religión/Valores Cívicos y Éticos',
  'PRI6_REL',
  2,
  'Ética y ciudadanía',
  '22222222-2222-6666-2222-222222222222'
);

-- =================================
-- SECUNDARIA SUBJECTS (Complete remaining courses)
-- =================================

-- 2º ESO
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd80',
  'Lengua Castellana y Literatura',
  'ESO2_LENGUA',
  4,
  'Literatura medieval y moderna',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd81',
  'Matemáticas',
  'ESO2_MATE',
  4,
  'Álgebra y funciones',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd82',
  'Lengua Extranjera (Inglés)',
  'ESO2_ING',
  3,
  'Inglés intermedio-avanzado',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd83',
  'Geografía e Historia',
  'ESO2_GH',
  3,
  'Historia medieval y moderna',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd84',
  'Física y Química',
  'ESO2_FQ',
  3,
  'Introducción a física y química',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd85',
  'Educación Física',
  'ESO2_EF',
  2,
  'Deportes y actividad física',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd86',
  'Religión/Valores Éticos',
  'ESO2_REL',
  1,
  'Ética y filosofía básica',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd87',
  'Música',
  'ESO2_MUS',
  2,
  'Historia de la música',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd88',
  'Educación Plástica, Visual y Audiovisual',
  'ESO2_PLAST',
  2,
  'Técnicas artísticas',
  '33333333-3333-2222-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abcd89',
  'Tecnología y Digitalización',
  'ESO2_TEC',
  3,
  'Programación y robótica',
  '33333333-3333-2222-3333-333333333333'
);

-- 3º ESO
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abcd90',
  'Lengua Castellana y Literatura',
  'ESO3_LENGUA',
  4,
  'Literatura clásica española',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd91',
  'Matemáticas',
  'ESO3_MATE',
  4,
  'Geometría y estadística',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd92',
  'Lengua Extranjera (Inglés)',
  'ESO3_ING',
  4,
  'Inglés avanzado',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd93',
  'Geografía e Historia',
  'ESO3_GH',
  3,
  'Historia contemporánea',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd94',
  'Biología y Geología',
  'ESO3_BIOL',
  2,
  'Biología humana y geología',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd95',
  'Física y Química',
  'ESO3_FQ',
  2,
  'Mecánica y reacciones químicas',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd96',
  'Educación Física',
  'ESO3_EF',
  2,
  'Deportes de equipo',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd97',
  'Religión/Valores Éticos',
  'ESO3_REL',
  1,
  'Filosofía y religión',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd98',
  'Tecnología y Digitalización',
  'ESO3_TEC',
  2,
  'Diseño e innovación tecnológica',
  '33333333-3333-3333-3333-333333333334'
),
(
  '01234567-89ab-cdef-0123-456789abcd99',
  'Educación Plástica, Visual y Audiovisual',
  'ESO3_PLAST',
  2,
  'Arte digital y multimedia',
  '33333333-3333-3333-3333-333333333334'
);

-- 4º ESO
INSERT INTO subjects (id, name, code, "weeklyHours", description, "courseId") VALUES
(
  '01234567-89ab-cdef-0123-456789abc100',
  'Lengua Castellana y Literatura',
  'ESO4_LENGUA',
  4,
  'Literatura universal',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc101',
  'Matemáticas Académicas',
  'ESO4_MATE_A',
  4,
  'Matemáticas orientadas a estudios académicos',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc102',
  'Lengua Extranjera (Inglés)',
  'ESO4_ING',
  4,
  'Inglés pre-bachillerato',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc103',
  'Geografía e Historia',
  'ESO4_GH',
  3,
  'Historia del siglo XX',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc104',
  'Biología y Geología',
  'ESO4_BIOL',
  3,
  'Genética y evolución',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc105',
  'Física y Química',
  'ESO4_FQ',
  3,
  'Física moderna y química orgánica',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc106',
  'Educación Física',
  'ESO4_EF',
  2,
  'Actividad física y salud',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc107',
  'Religión/Valores Éticos',
  'ESO4_REL',
  1,
  'Ética y filosofía',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc108',
  'Tecnología',
  'ESO4_TEC',
  3,
  'Proyectos tecnológicos',
  '33333333-3333-4444-3333-333333333333'
),
(
  '01234567-89ab-cdef-0123-456789abc109',
  'Economía y Emprendimiento',
  'ESO4_ECO',
  3,
  'Iniciación a la economía',
  '33333333-3333-4444-3333-333333333333'
);

-- =================================
-- CURRICULUM SUMMARY
-- =================================
-- Complete Spanish Educational Curriculum Created:
--
-- ✅ INFANTIL: 9 subjects total (3 per course × 3 courses)
-- ✅ PRIMARIA: 42 subjects total (6-7 per course × 6 courses)  
-- ✅ SECUNDARIA: 40 subjects total (8-10 per course × 4 courses)
-- 
-- TOTAL: 91 subjects covering complete Spanish curriculum
-- Following LOMLOE educational law standards
-- Academic Year: 2024-2025