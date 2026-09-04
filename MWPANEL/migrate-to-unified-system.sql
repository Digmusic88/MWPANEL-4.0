-- MIGRACIÓN COMPLETA AL SISTEMA UNIFICADO DE CALIFICACIONES
-- MW Panel 2.0 - Migración de datos existentes
-- Fecha: 2025-08-23
-- 
-- OBJETIVO: Migrar todas las calificaciones existentes al nuevo sistema unificado
-- manteniendo la trazabilidad y permitiendo rollback si es necesario

-- =====================================================
-- FASE 1: VERIFICACIONES PRE-MIGRACIÓN
-- =====================================================

-- Verificar estado del sistema
SELECT 'VERIFICACIÓN PRE-MIGRACIÓN' as fase;

-- Contar registros existentes
SELECT 
    'exam_grades' as tabla,
    COUNT(*) as registros_totales,
    COUNT(CASE WHEN numeric_grade IS NOT NULL THEN 1 END) as con_calificacion
FROM exam_grades

UNION ALL

SELECT 
    'centralized_grades' as tabla,
    COUNT(*) as registros_totales,
    COUNT(CASE WHEN final_grade IS NOT NULL THEN 1 END) as con_calificacion
FROM centralized_grades

UNION ALL

SELECT 
    'task_submissions' as tabla,
    COUNT(*) as registros_totales,
    COUNT(CASE WHEN grade IS NOT NULL THEN 1 END) as con_calificacion
FROM task_submissions;

-- =====================================================
-- FASE 2: MIGRACIÓN DE EXAM_GRADES
-- =====================================================

-- Migrar calificaciones de examen al sistema unificado
INSERT INTO unified_grades (
    student_id,
    subject_id, 
    evaluation_type,
    original_value,
    original_scale_id,
    hundred_scale_value,
    letter_grade,
    emoji_grade,
    descriptive_grade,
    comments,
    metadata,
    created_by_id,
    created_at,
    updated_at
)
SELECT 
    eg.student_id,
    COALESCE(t.subject_id, eg.task_id) as subject_id, -- Usar subject de task o task_id como fallback
    'exam' as evaluation_type,
    eg.numeric_grade as original_value,
    gs.id as original_scale_id,
    convert_to_hundred_scale(eg.numeric_grade, gs.name) as hundred_scale_value,
    eg.letter_grade,
    eg.emoji_grade,
    CASE 
        WHEN convert_to_hundred_scale(eg.numeric_grade, gs.name) >= 90 THEN 'Excelente'
        WHEN convert_to_hundred_scale(eg.numeric_grade, gs.name) >= 70 THEN 'Bueno'
        WHEN convert_to_hundred_scale(eg.numeric_grade, gs.name) >= 50 THEN 'Suficiente'
        ELSE 'Necesita Mejorar'
    END as descriptive_grade,
    eg.comments,
    jsonb_build_object(
        'migrated_from', 'exam_grades',
        'original_id', eg.id,
        'original_scale', eg.grade_scale,
        'migration_date', CURRENT_TIMESTAMP,
        'rubric_score', eg.rubric_score,
        'attendance_status', eg.attendance_status
    ) as metadata,
    eg.teacher_id as created_by_id,
    eg.created_at,
    eg.updated_at
FROM exam_grades eg
LEFT JOIN tasks t ON t.id = eg.task_id
LEFT JOIN grading_scales gs ON gs.name = CASE 
    WHEN eg.grade_scale = '1-10' THEN 'numeric_0_10'
    WHEN eg.grade_scale = '100' THEN 'numeric_100'
    ELSE 'numeric_100' -- Default fallback
END
LEFT JOIN unified_grades ug_existing ON ug_existing.metadata->>'original_id' = eg.id::text
WHERE eg.numeric_grade IS NOT NULL 
AND ug_existing.id IS NULL  -- Evitar duplicados
AND gs.id IS NOT NULL;      -- Solo migrar si tenemos escala válida

-- =====================================================
-- FASE 3: MIGRACIÓN DE CENTRALIZED_GRADES
-- =====================================================

-- Migrar calificaciones centralizadas
INSERT INTO unified_grades (
    student_id,
    subject_id,
    evaluation_type,
    original_value,
    original_scale_id,
    hundred_scale_value,
    academic_year_id,
    evaluation_period,
    weight_percentage,
    comments,
    metadata,
    created_by_id,
    created_at,
    updated_at
)
SELECT 
    cg.student_id,
    cg.subject_id,
    'final' as evaluation_type,
    cg.final_grade as original_value,
    gs_100.id as original_scale_id,  -- Asumimos que están en base 100
    cg.final_grade as hundred_scale_value, -- Ya está en base 100
    cg.academic_year_id,
    cg.evaluation_period,
    1.0 as weight_percentage,
    cg.ai_insights->>'summary' as comments,
    jsonb_build_object(
        'migrated_from', 'centralized_grades',
        'original_id', cg.id,
        'breakdown', cg.breakdown,
        'ai_insights', cg.ai_insights,
        'migration_date', CURRENT_TIMESTAMP
    ) as metadata,
    cg.created_by_id,
    cg.created_at,
    cg.updated_at
FROM centralized_grades cg
LEFT JOIN grading_scales gs_100 ON gs_100.name = 'numeric_100'
LEFT JOIN unified_grades ug_existing ON ug_existing.metadata->>'original_id' = cg.id::text
WHERE cg.final_grade IS NOT NULL
AND ug_existing.id IS NULL  -- Evitar duplicados
AND gs_100.id IS NOT NULL;

-- =====================================================
-- FASE 4: MIGRACIÓN DE TASK_SUBMISSIONS (SELECTIVA)
-- =====================================================

-- Migrar solo submissions con calificaciones finales
INSERT INTO unified_grades (
    student_id,
    subject_id,
    evaluation_type,
    original_value,
    original_scale_id,
    hundred_scale_value,
    comments,
    metadata,
    created_by_id,
    created_at,
    updated_at
)
SELECT 
    ts.student_id,
    t.subject_id,
    'assignment' as evaluation_type,
    COALESCE(ts.final_grade, ts.grade) as original_value,
    gs_100.id as original_scale_id,
    COALESCE(ts.final_grade, ts.grade) as hundred_scale_value,
    ts.teacher_comments as comments,
    jsonb_build_object(
        'migrated_from', 'task_submissions',
        'original_id', ts.id,
        'task_id', ts.task_id,
        'submission_status', ts.status,
        'submitted_at', ts.submitted_at,
        'graded_at', ts.graded_at,
        'migration_date', CURRENT_TIMESTAMP
    ) as metadata,
    ts.graded_by as created_by_id,
    COALESCE(ts.graded_at, ts.updated_at) as created_at,
    ts.updated_at
FROM task_submissions ts
JOIN tasks t ON t.id = ts.task_id
LEFT JOIN grading_scales gs_100 ON gs_100.name = 'numeric_100'
LEFT JOIN unified_grades ug_existing ON ug_existing.metadata->>'original_id' = ts.id::text
WHERE (ts.final_grade IS NOT NULL OR ts.grade IS NOT NULL)
AND ts.status = 'graded'
AND ug_existing.id IS NULL  -- Evitar duplicados
AND gs_100.id IS NOT NULL
AND t.subject_id IS NOT NULL;

-- =====================================================
-- FASE 5: VERIFICACIÓN POST-MIGRACIÓN
-- =====================================================

-- Contar registros migrados
SELECT 'VERIFICACIÓN POST-MIGRACIÓN' as fase;

SELECT 
    metadata->>'migrated_from' as tabla_origen,
    COUNT(*) as registros_migrados,
    AVG(hundred_scale_value) as promedio_100,
    MIN(hundred_scale_value) as minimo_100,
    MAX(hundred_scale_value) as maximo_100
FROM unified_grades 
WHERE metadata->>'migrated_from' IS NOT NULL
GROUP BY metadata->>'migrated_from';

-- Verificar distribución de calidad
SELECT 
    'DISTRIBUCIÓN DE CALIDAD' as info,
    COUNT(CASE WHEN hundred_scale_value >= 90 THEN 1 END) as excelente_90_plus,
    COUNT(CASE WHEN hundred_scale_value >= 70 AND hundred_scale_value < 90 THEN 1 END) as bueno_70_89,
    COUNT(CASE WHEN hundred_scale_value >= 50 AND hundred_scale_value < 70 THEN 1 END) as suficiente_50_69,
    COUNT(CASE WHEN hundred_scale_value < 50 THEN 1 END) as necesita_mejorar_menos_50
FROM unified_grades;

-- Verificar integridad de datos
SELECT 
    'VERIFICACIÓN DE INTEGRIDAD' as check_type,
    COUNT(CASE WHEN student_id IS NULL THEN 1 END) as estudiantes_nulos,
    COUNT(CASE WHEN subject_id IS NULL THEN 1 END) as materias_nulas,
    COUNT(CASE WHEN hundred_scale_value IS NULL THEN 1 END) as calificaciones_nulas,
    COUNT(CASE WHEN hundred_scale_value < 0 OR hundred_scale_value > 100 THEN 1 END) as fuera_de_rango
FROM unified_grades;

-- =====================================================
-- FASE 6: ÍNDICES Y OPTIMIZACIONES FINALES
-- =====================================================

-- Crear índices adicionales para performance
CREATE INDEX IF NOT EXISTS idx_unified_grades_hundred_value ON unified_grades(hundred_scale_value);
CREATE INDEX IF NOT EXISTS idx_unified_grades_quality_level ON unified_grades((
    CASE 
        WHEN hundred_scale_value >= 90 THEN 'Excelente'
        WHEN hundred_scale_value >= 70 THEN 'Bueno'
        WHEN hundred_scale_value >= 50 THEN 'Suficiente'
        ELSE 'Necesita Mejorar'
    END
));
CREATE INDEX IF NOT EXISTS idx_unified_grades_metadata_source ON unified_grades USING gin((metadata->>'migrated_from'));

-- Actualizar estadísticas de tabla
ANALYZE unified_grades;
ANALYZE grading_scales;

SELECT 'MIGRACIÓN COMPLETA AL SISTEMA UNIFICADO FINALIZADA' as status;
SELECT 'Total de calificaciones unificadas:' as info, COUNT(*) as total FROM unified_grades;