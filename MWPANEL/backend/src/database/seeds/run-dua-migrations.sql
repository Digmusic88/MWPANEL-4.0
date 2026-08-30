-- ============================================
-- MIGRACIONES DUA (Diseño Universal para el Aprendizaje)
-- Descripción: Crear tablas y estructuras para el sistema DUA
-- Fecha: 2025-01-15
-- ============================================

-- Crear tabla de perfiles DUA
CREATE TABLE IF NOT EXISTS dua_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    evaluated_by UUID NOT NULL REFERENCES users(id),
    learning_styles JSONB,
    multiple_intelligences JSONB,
    barriers_identified TEXT[],
    strengths TEXT[],
    challenges TEXT[],
    goals TEXT[],
    recommended_accommodations TEXT[],
    assessment_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Crear índices para perfiles DUA
CREATE UNIQUE INDEX IF NOT EXISTS idx_dua_profiles_student_unique ON dua_profiles(student_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_dua_profiles_evaluated_by ON dua_profiles(evaluated_by);
CREATE INDEX IF NOT EXISTS idx_dua_profiles_is_active ON dua_profiles(is_active);

-- Crear enum para tipos de acomodación
DO $$ BEGIN
    CREATE TYPE accommodation_type AS ENUM (
        'PRESENTATION',
        'RESPONSE',
        'SETTING',
        'TIMING',
        'SCHEDULING',
        'ORGANIZATION',
        'ASSISTIVE_TECHNOLOGY'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Crear enum para estados de acomodación
DO $$ BEGIN
    CREATE TYPE accommodation_status AS ENUM (
        'DRAFT',
        'PENDING_APPROVAL',
        'APPROVED',
        'REJECTED',
        'ACTIVE',
        'SUSPENDED',
        'EXPIRED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Crear tabla de acomodaciones DUA
CREATE TABLE IF NOT EXISTS dua_accommodations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    type accommodation_type NOT NULL,
    status accommodation_status DEFAULT 'DRAFT',
    details JSONB NOT NULL,
    applicable_subjects TEXT[],
    applicable_activities TEXT[],
    start_date DATE,
    end_date DATE,
    justification TEXT,
    expected_outcomes TEXT,
    approval_workflow JSONB,
    requires_family_consent BOOLEAN DEFAULT FALSE,
    family_consent_received BOOLEAN DEFAULT FALSE,
    family_consent_date DATE,
    is_template BOOLEAN DEFAULT FALSE,
    times_used_from_template INTEGER DEFAULT 0,
    tags TEXT[],
    dua_profile_id UUID NOT NULL REFERENCES dua_profiles(id) ON DELETE CASCADE,
    created_by_id UUID NOT NULL REFERENCES users(id),
    last_modified_by_id UUID REFERENCES users(id),
    status_comments TEXT,
    approved_by_id UUID REFERENCES users(id),
    approved_date TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Crear índices para acomodaciones DUA
CREATE INDEX IF NOT EXISTS idx_dua_accommodations_profile ON dua_accommodations(dua_profile_id);
CREATE INDEX IF NOT EXISTS idx_dua_accommodations_created_by ON dua_accommodations(created_by_id);
CREATE INDEX IF NOT EXISTS idx_dua_accommodations_status ON dua_accommodations(status);
CREATE INDEX IF NOT EXISTS idx_dua_accommodations_type ON dua_accommodations(type);

-- Crear tabla de efectividad de acomodaciones
CREATE TABLE IF NOT EXISTS accommodation_effectiveness (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    accommodation_id UUID NOT NULL REFERENCES dua_accommodations(id) ON DELETE CASCADE,
    evaluated_by UUID NOT NULL REFERENCES users(id),
    evaluation_date DATE NOT NULL,
    effectiveness_rating INTEGER NOT NULL CHECK (effectiveness_rating >= 1 AND effectiveness_rating <= 5),
    observations TEXT,
    evidences TEXT[],
    improvements TEXT[],
    recommendations TEXT[],
    implementation_ease INTEGER CHECK (implementation_ease >= 1 AND implementation_ease <= 5),
    student_acceptance INTEGER CHECK (student_acceptance >= 1 AND student_acceptance <= 5),
    continuity_recommendation VARCHAR(20) CHECK (continuity_recommendation IN ('CONTINUE', 'MODIFY', 'DISCONTINUE', 'INCREASE', 'DECREASE')),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Crear índices para efectividad de acomodaciones
CREATE INDEX IF NOT EXISTS idx_accommodation_effectiveness_accommodation ON accommodation_effectiveness(accommodation_id);
CREATE INDEX IF NOT EXISTS idx_accommodation_effectiveness_evaluated_by ON accommodation_effectiveness(evaluated_by);
CREATE INDEX IF NOT EXISTS idx_accommodation_effectiveness_date ON accommodation_effectiveness(evaluation_date);
CREATE INDEX IF NOT EXISTS idx_accommodation_effectiveness_rating ON accommodation_effectiveness(effectiveness_rating);

-- Crear función para actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Crear triggers para updated_at
DROP TRIGGER IF EXISTS update_dua_profiles_updated_at ON dua_profiles;
CREATE TRIGGER update_dua_profiles_updated_at
    BEFORE UPDATE ON dua_profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_dua_accommodations_updated_at ON dua_accommodations;
CREATE TRIGGER update_dua_accommodations_updated_at
    BEFORE UPDATE ON dua_accommodations
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_accommodation_effectiveness_updated_at ON accommodation_effectiveness;
CREATE TRIGGER update_accommodation_effectiveness_updated_at
    BEFORE UPDATE ON accommodation_effectiveness
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Comentarios en las tablas
COMMENT ON TABLE dua_profiles IS 'Perfiles DUA (Diseño Universal para el Aprendizaje) de estudiantes';
COMMENT ON TABLE dua_accommodations IS 'Acomodaciones específicas basadas en perfiles DUA';
COMMENT ON TABLE accommodation_effectiveness IS 'Evaluaciones de efectividad de acomodaciones DUA';

-- Comentarios en columnas importantes
COMMENT ON COLUMN dua_profiles.learning_styles IS 'Estilos de aprendizaje (visual, auditivo, kinestésico, lectura/escritura)';
COMMENT ON COLUMN dua_profiles.multiple_intelligences IS 'Inteligencias múltiples según teoría de Gardner';
COMMENT ON COLUMN dua_accommodations.details IS 'Detalles específicos de la acomodación en formato JSON';
COMMENT ON COLUMN dua_accommodations.approval_workflow IS 'Flujo de aprobación con diferentes niveles';

-- Insertar datos de ejemplo si las tablas están vacías
-- (Solo para desarrollo, remover en producción)
INSERT INTO dua_profiles (student_id, evaluated_by, learning_styles, multiple_intelligences, barriers_identified, strengths, challenges, goals, recommended_accommodations, notes)
SELECT
    s.id,
    u.id,
    '{"visual": "high", "auditory": "medium", "kinesthetic": "low", "readingWriting": "medium"}',
    '{"linguistic": "high", "logicalMathematical": "medium", "spatial": "high", "bodilyKinesthetic": "low"}',
    ARRAY['Dificultad para concentrarse en entornos ruidosos', 'Necesita tiempo adicional para procesar información'],
    ARRAY['Excelente comprensión visual', 'Buenas habilidades de comunicación'],
    ARRAY['Distracción en ambientes ruidosos', 'Dificultad para seguir instrucciones largas'],
    ARRAY['Mejorar la concentración', 'Desarrollar estrategias de procesamiento'],
    ARRAY['Ubicación preferencial', 'Instrucciones escritas', 'Tiempo adicional'],
    'Perfil de ejemplo para testing'
FROM students s
CROSS JOIN (SELECT id FROM users WHERE role = 'teacher' LIMIT 1) u
WHERE s.id IN (SELECT id FROM students LIMIT 1)
AND NOT EXISTS (SELECT 1 FROM dua_profiles WHERE student_id = s.id)
LIMIT 1;

COMMIT;

-- Mensaje de finalización
SELECT 'Sistema DUA inicializado correctamente' AS mensaje;