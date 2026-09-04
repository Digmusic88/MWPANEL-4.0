-- SCRIPT DE CORRECCIÓN DE INCONSISTENCIAS DE ESCALAS DE CALIFICACIONES
-- MW Panel 2.0 - Corrección Crítica
-- Fecha: 2025-08-23
-- Backup previo: database_20250823_135023.sql.gz

-- =====================================================
-- FASE 1: ANÁLISIS PRE-CORRECCIÓN
-- =====================================================

-- Ver estado actual antes de corregir
SELECT 'ESTADO ANTES DE CORRECCIÓN' as fase;

SELECT 
    grade_scale,
    COUNT(*) as registros,
    MIN(numeric_grade) as min_valor,
    MAX(numeric_grade) as max_valor,
    AVG(numeric_grade) as promedio,
    CASE 
        WHEN grade_scale = '1-10' AND MAX(numeric_grade) > 10 THEN '❌ PROBLEMÁTICO'
        WHEN grade_scale = '100' AND (MAX(numeric_grade) > 100 OR MIN(numeric_grade) < 0) THEN '❌ PROBLEMÁTICO'
        ELSE '✅ OK'
    END as estado
FROM exam_grades 
WHERE numeric_grade IS NOT NULL
GROUP BY grade_scale
ORDER BY grade_scale;

-- Identificar registros específicos problemáticos
SELECT 
    id,
    task_id,
    student_id,
    grade_scale,
    numeric_grade,
    'Valor fuera de rango' as problema
FROM exam_grades 
WHERE (grade_scale = '1-10' AND numeric_grade > 10)
   OR (grade_scale = '100' AND (numeric_grade > 100 OR numeric_grade < 0));

-- =====================================================
-- FASE 2: CORRECCIÓN DE ESCALAS PROBLEMÁTICAS
-- =====================================================

-- Iniciar transacción
BEGIN;

-- Crear tabla de auditoría para esta corrección
CREATE TABLE IF NOT EXISTS grade_scale_corrections_audit (
    id SERIAL PRIMARY KEY,
    exam_grade_id UUID,
    task_id UUID,
    student_id UUID,
    old_grade_scale VARCHAR(20),
    old_numeric_grade NUMERIC(5,2),
    new_grade_scale VARCHAR(20),
    new_numeric_grade NUMERIC(5,2),
    correction_reason TEXT,
    corrected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- CORRECCIÓN 1: Valores en escala 1-10 que exceden 10
-- Estrategia: Si está en escala 1-10 pero valor > 10, convertir a escala 100
INSERT INTO grade_scale_corrections_audit (
    exam_grade_id, task_id, student_id, old_grade_scale, old_numeric_grade, 
    new_grade_scale, new_numeric_grade, correction_reason
)
SELECT 
    id, task_id, student_id, grade_scale, numeric_grade,
    '100' as new_grade_scale,
    numeric_grade as new_numeric_grade,  -- Mantener el valor, cambiar solo la escala
    'Valor excedía máximo de escala 1-10, reclasificado como escala 100'
FROM exam_grades
WHERE grade_scale = '1-10' AND numeric_grade > 10;

-- Aplicar la corrección
UPDATE exam_grades 
SET grade_scale = '100'
WHERE grade_scale = '1-10' AND numeric_grade > 10;

-- CORRECCIÓN 2: Verificar si hay otros problemas
-- (Por ahora no hay otras correcciones necesarias según el análisis)

-- =====================================================
-- FASE 3: VALIDACIÓN POST-CORRECCIÓN
-- =====================================================

-- Ver estado después de la corrección
SELECT 'ESTADO DESPUÉS DE CORRECCIÓN' as fase;

SELECT 
    grade_scale,
    COUNT(*) as registros,
    MIN(numeric_grade) as min_valor,
    MAX(numeric_grade) as max_valor,
    AVG(numeric_grade) as promedio,
    CASE 
        WHEN grade_scale = '1-10' AND MAX(numeric_grade) > 10 THEN '❌ PROBLEMÁTICO'
        WHEN grade_scale = '100' AND (MAX(numeric_grade) > 100 OR MIN(numeric_grade) < 0) THEN '❌ PROBLEMÁTICO'
        ELSE '✅ OK'
    END as estado
FROM exam_grades 
WHERE numeric_grade IS NOT NULL
GROUP BY grade_scale
ORDER BY grade_scale;

-- Verificar que no queden inconsistencias
SELECT COUNT(*) as problemas_restantes
FROM exam_grades 
WHERE (grade_scale = '1-10' AND numeric_grade > 10)
   OR (grade_scale = '100' AND (numeric_grade > 100 OR numeric_grade < 0));

-- Mostrar resumen de correcciones aplicadas
SELECT 
    COUNT(*) as registros_corregidos,
    old_grade_scale,
    new_grade_scale,
    correction_reason
FROM grade_scale_corrections_audit 
GROUP BY old_grade_scale, new_grade_scale, correction_reason;

-- =====================================================
-- FASE 4: VERIFICACIÓN DE INTEGRIDAD
-- =====================================================

-- Verificar que los foreign keys siguen válidos
SELECT 
    'Foreign key integrity check' as verification,
    COUNT(*) as valid_references
FROM exam_grades eg
JOIN tasks t ON t.id = eg.task_id
JOIN students s ON s.id = eg.student_id;

-- Verificar triggers y funciones siguen funcionando
-- (Los triggers se ejecutarán automáticamente en las actualizaciones)

-- =====================================================
-- CONFIRMACIÓN FINAL
-- =====================================================

-- Si todo está correcto, hacer COMMIT
-- Si hay algún problema, hacer ROLLBACK

-- COMMIT; -- Descomentar si todo está bien
-- ROLLBACK; -- Usar si hay algún problema

SELECT 'CORRECCIÓN COMPLETADA - Revisar resultados antes de hacer COMMIT' as status;