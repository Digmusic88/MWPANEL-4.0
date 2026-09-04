-- SQL script to create DUA tables manually
-- Based on the DUA entities in the backend

-- Create dua_profiles table
CREATE TABLE IF NOT EXISTS dua_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "studentId" UUID NOT NULL,
    "evaluatedBy" UUID NOT NULL,
    "learningStyles" JSONB,
    "multipleIntelligences" JSONB,
    "barriersIdentified" TEXT[],
    "strengths" TEXT[],
    "challenges" TEXT[],
    "goals" TEXT[],
    "recommendedAccommodations" TEXT[],
    "assessmentDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FK_dua_profiles_student" FOREIGN KEY ("studentId") REFERENCES students(id),
    CONSTRAINT "FK_dua_profiles_evaluator" FOREIGN KEY ("evaluatedBy") REFERENCES teachers(id)
);

-- Create indexes for dua_profiles
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_dua_profiles_studentId" ON dua_profiles ("studentId");
CREATE INDEX IF NOT EXISTS "IDX_dua_profiles_evaluatedBy" ON dua_profiles ("evaluatedBy");
CREATE INDEX IF NOT EXISTS "IDX_dua_profiles_isActive" ON dua_profiles ("isActive");

-- Create dua_accommodations table
CREATE TABLE IF NOT EXISTS dua_accommodations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "duaProfileId" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "implementation" TEXT,
    "resources" TEXT[],
    "subjects" TEXT[],
    "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    "priority" VARCHAR(10) NOT NULL DEFAULT 'medium',
    "effectiveness" INTEGER CHECK ("effectiveness" >= 1 AND "effectiveness" <= 5),
    "createdById" UUID NOT NULL,
    "lastModifiedById" UUID,
    "approvedById" UUID,
    "approvedDate" TIMESTAMPTZ,
    "statusComments" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FK_dua_accommodations_profile" FOREIGN KEY ("duaProfileId") REFERENCES dua_profiles(id),
    CONSTRAINT "FK_dua_accommodations_creator" FOREIGN KEY ("createdById") REFERENCES teachers(id),
    CONSTRAINT "FK_dua_accommodations_modifier" FOREIGN KEY ("lastModifiedById") REFERENCES teachers(id),
    CONSTRAINT "FK_dua_accommodations_approver" FOREIGN KEY ("approvedById") REFERENCES teachers(id)
);

-- Create indexes for dua_accommodations
CREATE INDEX IF NOT EXISTS "IDX_dua_accommodations_duaProfileId" ON dua_accommodations ("duaProfileId");
CREATE INDEX IF NOT EXISTS "IDX_dua_accommodations_createdById" ON dua_accommodations ("createdById");
CREATE INDEX IF NOT EXISTS "IDX_dua_accommodations_status" ON dua_accommodations ("status");
CREATE INDEX IF NOT EXISTS "IDX_dua_accommodations_type" ON dua_accommodations ("type");
CREATE INDEX IF NOT EXISTS "IDX_dua_accommodations_isActive" ON dua_accommodations ("isActive");

-- Create accommodation_effectiveness table
CREATE TABLE IF NOT EXISTS accommodation_effectiveness (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "accommodationId" UUID NOT NULL,
    "effectivenessRating" INTEGER NOT NULL CHECK ("effectivenessRating" >= 1 AND "effectivenessRating" <= 5),
    "observations" TEXT,
    "recommendations" TEXT,
    "evaluationDate" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evaluatedBy" UUID NOT NULL,
    "studentFeedback" TEXT,
    "nextReviewDate" TIMESTAMPTZ,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FK_accommodation_effectiveness_accommodation" FOREIGN KEY ("accommodationId") REFERENCES dua_accommodations(id),
    CONSTRAINT "FK_accommodation_effectiveness_evaluator" FOREIGN KEY ("evaluatedBy") REFERENCES teachers(id)
);

-- Create indexes for accommodation_effectiveness
CREATE INDEX IF NOT EXISTS "IDX_accommodation_effectiveness_accommodationId" ON accommodation_effectiveness ("accommodationId");
CREATE INDEX IF NOT EXISTS "IDX_accommodation_effectiveness_evaluatedBy" ON accommodation_effectiveness ("evaluatedBy");
CREATE INDEX IF NOT EXISTS "IDX_accommodation_effectiveness_evaluationDate" ON accommodation_effectiveness ("evaluationDate");
CREATE INDEX IF NOT EXISTS "IDX_accommodation_effectiveness_isActive" ON accommodation_effectiveness ("isActive");

-- Grant permissions
GRANT ALL PRIVILEGES ON TABLE dua_profiles TO mwpanel;
GRANT ALL PRIVILEGES ON TABLE dua_accommodations TO mwpanel;
GRANT ALL PRIVILEGES ON TABLE accommodation_effectiveness TO mwpanel;