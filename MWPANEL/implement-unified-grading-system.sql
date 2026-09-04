-- IMPLEMENTACIÓN DEL SISTEMA UNIFICADO DE CALIFICACIONES 0-100
-- MW Panel 2.0 - Sistema de Conversión Automática Universal
-- Fecha: 2025-08-23
-- Basado en: Plan de implementación optimizada

-- =====================================================
-- FASE 1: CREAR ESTRUCTURA DE ESCALAS DE CONVERSIÓN
-- =====================================================

-- Tabla maestra de escalas de conversión
CREATE TABLE IF NOT EXISTS grading_scales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL UNIQUE,
    scale_type VARCHAR(50) NOT NULL CHECK (scale_type IN ('numeric','letter','emoji','descriptive','custom')),
    conversion_rules JSONB NOT NULL,
    is_default BOOLEAN DEFAULT false,
    description TEXT,
    created_by UUID REFERENCES users(id),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Índices para rendimiento
CREATE INDEX IF NOT EXISTS idx_grading_scales_type ON grading_scales(scale_type);
CREATE INDEX IF NOT EXISTS idx_grading_scales_active ON grading_scales(is_active);
CREATE INDEX IF NOT EXISTS idx_grading_scales_default ON grading_scales(is_default);

-- =====================================================
-- FASE 2: INSERTAR ESCALAS PREDEFINIDAS
-- =====================================================

-- Escala numérica 0-10 (tradicional española)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Numérica 0-10 (Tradicional Española)',
    'numeric',
    '{"formula": "value * 10", "min_input": 0, "max_input": 10, "examples": {"0": 0, "5": 50, "10": 100}}',
    false,
    'Escala tradicional española convertida automáticamente a base 100'
) ON CONFLICT (name) DO NOTHING;

-- Escala numérica 0-100 (internacional)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Numérica 0-100 (Internacional)',
    'numeric',
    '{"formula": "value", "min_input": 0, "max_input": 100, "examples": {"0": 0, "50": 50, "100": 100}}',
    true,
    'Escala base internacional, no requiere conversión'
) ON CONFLICT (name) DO NOTHING;

-- Escala por letras (estadounidense)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Letras A-F (Estadounidense)',
    'letter',
    '{
        "A+": {"min": 97, "max": 100}, "A": {"min": 93, "max": 96}, "A-": {"min": 90, "max": 92},
        "B+": {"min": 87, "max": 89}, "B": {"min": 83, "max": 86}, "B-": {"min": 80, "max": 82},
        "C+": {"min": 77, "max": 79}, "C": {"min": 73, "max": 76}, "C-": {"min": 70, "max": 72},
        "D+": {"min": 67, "max": 69}, "D": {"min": 63, "max": 66}, "D-": {"min": 60, "max": 62},
        "F": {"min": 0, "max": 59}
    }',
    false,
    'Escala de letras estadounidense con conversión automática'
) ON CONFLICT (name) DO NOTHING;

-- Escala de emojis (evaluación emocional)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Emojis (Evaluación Emocional)',
    'emoji',
    '{
        "😊": {"min": 90, "max": 100, "label": "Excelente"},
        "🙂": {"min": 80, "max": 89, "label": "Muy bueno"}, 
        "😐": {"min": 70, "max": 79, "label": "Bueno"},
        "😕": {"min": 60, "max": 69, "label": "Suficiente"},
        "☹️": {"min": 50, "max": 59, "label": "Insuficiente"},
        "😢": {"min": 0, "max": 49, "label": "Muy insuficiente"}
    }',
    false,
    'Escala emocional con emojis para evaluación visual'
) ON CONFLICT (name) DO NOTHING;

-- Escala descriptiva (competencias)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Descriptiva (Competencias)',
    'descriptive',
    '{
        "Excelente": {"min": 90, "max": 100},
        "Muy Bueno": {"min": 80, "max": 89},
        "Bueno": {"min": 70, "max": 79},
        "Suficiente": {"min": 50, "max": 69},
        "Insuficiente": {"min": 0, "max": 49}
    }',
    false,
    'Evaluación descriptiva por competencias educativas'
) ON CONFLICT (name) DO NOTHING;

-- Escala 1-5 (competencias detalladas)
INSERT INTO grading_scales (name, scale_type, conversion_rules, is_default, description)
VALUES (
    'Competencias 1-5 (Detallada)',
    'numeric',
    '{
        "1": {"min": 0, "max": 20, "label": "No alcanzado"},
        "2": {"min": 21, "max": 40, "label": "En desarrollo"},
        "3": {"min": 41, "max": 60, "label": "Alcanzado"},
        "4": {"min": 61, "max": 80, "label": "Avanzado"},
        "5": {"min": 81, "max": 100, "label": "Sobresaliente"}
    }',
    false,
    'Escala de competencias educativas 1-5 con conversión detallada'
) ON CONFLICT (name) DO NOTHING;

-- =====================================================
-- FASE 3: CREAR TABLA DE CALIFICACIONES UNIFICADA
-- =====================================================

-- Tabla de calificaciones unificada (nueva estructura)
CREATE TABLE IF NOT EXISTS unified_grades (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    gradable_type VARCHAR(50) NOT NULL CHECK (gradable_type IN ('assignment','exam','participation','project','quiz','other')),
    gradable_id UUID NOT NULL, -- Referencia a la tarea/examen específico
    
    -- Valores originales
    original_value VARCHAR(50), -- Valor original como se ingresó
    original_scale_id UUID REFERENCES grading_scales(id), -- Escala usada originalmente
    
    -- Valor unificado (SIEMPRE 0-100)
    grade_value DECIMAL(5,2) CHECK (grade_value IS NULL OR (grade_value >= 0 AND grade_value <= 100)),
    
    -- Estados especiales
    is_absent BOOLEAN DEFAULT false, -- Estudiante ausente
    is_not_submitted BOOLEAN DEFAULT false, -- Tarea no entregada
    is_excused BOOLEAN DEFAULT false, -- Justificado
    
    -- Metadatos
    teacher_id UUID NOT NULL REFERENCES teachers(id),
    graded_at TIMESTAMP,
    comments TEXT,
    metadata JSONB, -- Información adicional (rúbricas, etc.)
    
    -- Auditoría
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Constraints
    UNIQUE(student_id, gradable_type, gradable_id)
);

-- Índices para rendimiento
CREATE INDEX IF NOT EXISTS idx_unified_grades_student ON unified_grades(student_id);
CREATE INDEX IF NOT EXISTS idx_unified_grades_gradable ON unified_grades(gradable_type, gradable_id);
CREATE INDEX IF NOT EXISTS idx_unified_grades_teacher ON unified_grades(teacher_id);
CREATE INDEX IF NOT EXISTS idx_unified_grades_value ON unified_grades(grade_value);
CREATE INDEX IF NOT EXISTS idx_unified_grades_graded_at ON unified_grades(graded_at);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_unified_grades_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_unified_grades_updated_at
    BEFORE UPDATE ON unified_grades
    FOR EACH ROW
    EXECUTE FUNCTION update_unified_grades_updated_at();

-- =====================================================
-- FASE 4: FUNCIÓN DE CONVERSIÓN UNIVERSAL
-- =====================================================

CREATE OR REPLACE FUNCTION convert_to_hundred_scale(
    p_value TEXT,
    p_scale_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_result JSONB;
    v_numeric_result DECIMAL(5,2);
    v_conversion_rules JSONB;
    v_scale_type VARCHAR(50);
    v_scale_name VARCHAR(100);
BEGIN
    -- Inicializar resultado
    v_result := '{"success": false, "value": null, "display": "Sin datos", "status": "no_data"}'::JSONB;
    
    -- Casos especiales: NULL, vacío, ausente, no entregado
    IF p_value IS NULL OR TRIM(p_value) = '' THEN
        RETURN '{"success": true, "value": null, "display": "Sin datos", "status": "no_data"}'::JSONB;
    END IF;
    
    -- Detectar estados especiales
    IF LOWER(TRIM(p_value)) IN ('ausente', 'absent', 'abs', 'a', 'falta') THEN
        RETURN '{"success": true, "value": null, "display": "Ausente", "status": "absent"}'::JSONB;
    END IF;
    
    IF LOWER(TRIM(p_value)) IN ('no entregado', 'sin entregar', 'ne', 'not submitted', 'missing', 'pendiente', 'np') THEN
        RETURN '{"success": true, "value": null, "display": "No entregado", "status": "not_submitted"}'::JSONB;
    END IF;
    
    -- Si es numérico, verificar rango
    IF p_value ~ '^[0-9]+\.?[0-9]*$' THEN
        v_numeric_result := p_value::DECIMAL(5,2);
        
        -- Si ya está en escala 0-100
        IF v_numeric_result >= 0 AND v_numeric_result <= 100 THEN
            RETURN jsonb_build_object(
                'success', true,
                'value', v_numeric_result,
                'display', v_numeric_result::TEXT,
                'original_value', p_value,
                'status', 'graded'
            );
        END IF;
        
        -- Si está en escala 0-10
        IF v_numeric_result >= 0 AND v_numeric_result <= 10 THEN
            v_numeric_result := v_numeric_result * 10;
            RETURN jsonb_build_object(
                'success', true,
                'value', v_numeric_result,
                'display', v_numeric_result::TEXT,
                'original_value', p_value,
                'original_scale', '0-10',
                'status', 'graded'
            );
        END IF;
        
        -- Si está en escala 0-20
        IF v_numeric_result >= 0 AND v_numeric_result <= 20 THEN
            v_numeric_result := v_numeric_result * 5;
            RETURN jsonb_build_object(
                'success', true,
                'value', v_numeric_result,
                'display', v_numeric_result::TEXT,
                'original_value', p_value,
                'original_scale', '0-20',
                'status', 'graded'
            );
        END IF;
        
        -- Si está en escala 1-5 (competencias)
        IF v_numeric_result >= 1 AND v_numeric_result <= 5 THEN
            v_numeric_result := (v_numeric_result - 1) * 25; -- 1->0, 2->25, 3->50, 4->75, 5->100
            RETURN jsonb_build_object(
                'success', true,
                'value', v_numeric_result,
                'display', v_numeric_result::TEXT,
                'original_value', p_value,
                'original_scale', '1-5',
                'status', 'graded'
            );
        END IF;
    END IF;
    
    -- Conversión usando escala específica
    IF p_scale_id IS NOT NULL THEN
        SELECT conversion_rules, scale_type, name 
        INTO v_conversion_rules, v_scale_type, v_scale_name
        FROM grading_scales 
        WHERE id = p_scale_id AND is_active = true;
        
        IF v_conversion_rules IS NOT NULL THEN
            -- Aplicar conversión según tipo de escala
            CASE v_scale_type
                WHEN 'letter', 'emoji', 'descriptive' THEN
                    -- Buscar valor exacto en las reglas
                    IF v_conversion_rules ? UPPER(TRIM(p_value)) THEN
                        v_numeric_result := ((v_conversion_rules->>UPPER(TRIM(p_value))::TEXT)::JSONB->>'min')::DECIMAL(5,2);
                        RETURN jsonb_build_object(
                            'success', true,
                            'value', v_numeric_result,
                            'display', v_numeric_result::TEXT,
                            'original_value', p_value,
                            'original_scale', v_scale_name,
                            'status', 'graded'
                        );
                    END IF;
                ELSE
                    -- Otros tipos de conversión
                    NULL; -- Por ahora
            END CASE;
        END IF;
    END IF;
    
    -- Auto-detección de escalas comunes
    
    -- Detectar letras A-F
    IF p_value ~* '^[A-F][+-]?$' THEN
        CASE UPPER(TRIM(p_value))
            WHEN 'A+', 'A' THEN v_numeric_result := 95;
            WHEN 'A-' THEN v_numeric_result := 90;
            WHEN 'B+', 'B' THEN v_numeric_result := 85;
            WHEN 'B-' THEN v_numeric_result := 80;
            WHEN 'C+', 'C' THEN v_numeric_result := 75;
            WHEN 'C-' THEN v_numeric_result := 70;
            WHEN 'D+', 'D' THEN v_numeric_result := 65;
            WHEN 'D-' THEN v_numeric_result := 60;
            WHEN 'F' THEN v_numeric_result := 30;
            ELSE v_numeric_result := NULL;
        END CASE;
        
        IF v_numeric_result IS NOT NULL THEN
            RETURN jsonb_build_object(
                'success', true,
                'value', v_numeric_result,
                'display', v_numeric_result::TEXT,
                'original_value', p_value,
                'detected_scale', 'US Letter Grade',
                'status', 'graded'
            );
        END IF;
    END IF;
    
    -- Detectar emojis comunes
    CASE p_value
        WHEN '😊' THEN v_numeric_result := 95;
        WHEN '🙂' THEN v_numeric_result := 85;
        WHEN '😐' THEN v_numeric_result := 75;
        WHEN '😕' THEN v_numeric_result := 65;
        WHEN '☹️' THEN v_numeric_result := 55;
        WHEN '😢' THEN v_numeric_result := 25;
        ELSE v_numeric_result := NULL;
    END CASE;
    
    IF v_numeric_result IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'value', v_numeric_result,
            'display', v_numeric_result::TEXT,
            'original_value', p_value,
            'detected_scale', 'Emoji Scale',
            'status', 'graded'
        );
    END IF;
    
    -- Detectar descriptivos en español
    IF LOWER(TRIM(p_value)) LIKE '%excelente%' THEN v_numeric_result := 95;
    ELSIF LOWER(TRIM(p_value)) LIKE '%muy bueno%' THEN v_numeric_result := 85;
    ELSIF LOWER(TRIM(p_value)) LIKE '%bueno%' THEN v_numeric_result := 75;
    ELSIF LOWER(TRIM(p_value)) LIKE '%suficiente%' THEN v_numeric_result := 60;
    ELSIF LOWER(TRIM(p_value)) LIKE '%insuficiente%' THEN v_numeric_result := 30;
    END IF;
    
    IF v_numeric_result IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'value', v_numeric_result,
            'display', v_numeric_result::TEXT,
            'original_value', p_value,
            'detected_scale', 'Spanish Descriptive',
            'status', 'graded'
        );
    END IF;
    
    -- Si no se puede convertir
    RETURN jsonb_build_object(
        'success', false,
        'value', null,
        'display', p_value,
        'original_value', p_value,
        'status', 'unconvertible',
        'error', 'No se pudo convertir a escala 0-100'
    );
END;
$$;

-- =====================================================
-- FASE 5: VISTA PARA REPORTES
-- =====================================================

CREATE OR REPLACE VIEW unified_grade_reports AS
SELECT 
    ug.id,
    s.id as student_id,
    up."firstName" || ' ' || up."lastName" as student_name,
    s."enrollmentNumber" as enrollment_number,
    ug.gradable_type,
    ug.gradable_id,
    
    -- Mostrar calificación según estado
    CASE 
        WHEN ug.is_absent = true THEN 'Ausente'
        WHEN ug.is_not_submitted = true THEN 'No entregado'
        WHEN ug.is_excused = true THEN 'Justificado'
        WHEN ug.grade_value IS NULL THEN 'Sin datos'
        ELSE ug.grade_value::TEXT
    END as display_grade,
    
    ug.grade_value as numeric_grade, -- Para cálculos
    ug.original_value,
    gs.name as original_scale_name,
    ug.teacher_id,
    ut."firstName" || ' ' || ut."lastName" as teacher_name,
    ug.graded_at,
    ug.comments,
    ug.created_at,
    ug.updated_at
FROM unified_grades ug
JOIN students s ON s.id = ug.student_id
JOIN users u ON u.id = s."userId"
JOIN user_profiles up ON up."userId" = u.id
LEFT JOIN grading_scales gs ON gs.id = ug.original_scale_id
LEFT JOIN teachers t ON t.id = ug.teacher_id
LEFT JOIN users ut ON ut.id = t."userId";

-- =====================================================
-- CONFIRMACIÓN
-- =====================================================

SELECT 'SISTEMA UNIFICADO DE CALIFICACIONES 0-100 IMPLEMENTADO EXITOSAMENTE' as status;

-- Mostrar escalas creadas
SELECT 
    name,
    scale_type,
    is_default,
    description
FROM grading_scales 
WHERE is_active = true
ORDER BY is_default DESC, scale_type, name;