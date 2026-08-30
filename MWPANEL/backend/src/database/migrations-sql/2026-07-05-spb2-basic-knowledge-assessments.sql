-- SP-B2: marcado por saber básico (3 estados) -> fuente del roll-up a criterios
BEGIN;

CREATE TABLE IF NOT EXISTS basic_knowledge_assessments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "studentId" uuid NOT NULL,
  "basicKnowledgeId" uuid NOT NULL,
  "subjectAssignmentId" uuid NOT NULL,
  "evaluationPeriodId" uuid NOT NULL,
  "teacherId" uuid NOT NULL,
  "levelValue" varchar(16) NOT NULL,
  "assessedAt" timestamptz NOT NULL DEFAULT now(),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "UQ_bka_student_saber_period"
  ON basic_knowledge_assessments ("studentId", "basicKnowledgeId", "evaluationPeriodId");
CREATE INDEX IF NOT EXISTS "IDX_bka_assignment_period"
  ON basic_knowledge_assessments ("subjectAssignmentId", "evaluationPeriodId");

INSERT INTO migrations (timestamp, name)
SELECT 1791600000000, 'SpB2BasicKnowledgeAssessments1791600000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'SpB2BasicKnowledgeAssessments1791600000000');

COMMIT;
