CREATE TABLE IF NOT EXISTS work_basic_knowledge_assessments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "studentId" uuid NOT NULL,
  "basicKnowledgeId" uuid NOT NULL,
  "workId" uuid NOT NULL,
  "workType" varchar(16) NOT NULL,
  "subjectAssignmentId" uuid NOT NULL,
  "evaluationPeriodId" uuid NOT NULL,
  "teacherId" uuid NOT NULL,
  "levelValue" varchar(16) NOT NULL,
  "assessedAt" timestamptz NOT NULL DEFAULT now(),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_wbka_student_saber_work_period"
  ON work_basic_knowledge_assessments ("studentId", "basicKnowledgeId", "workId", "evaluationPeriodId");
CREATE INDEX IF NOT EXISTS "IDX_wbka_work"
  ON work_basic_knowledge_assessments ("workId", "workType");
CREATE INDEX IF NOT EXISTS "IDX_wbka_student_period"
  ON work_basic_knowledge_assessments ("studentId", "evaluationPeriodId");

INSERT INTO migrations (timestamp, name)
SELECT 1751700000000, 'CreateWorkBasicKnowledgeAssessments1751700000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'CreateWorkBasicKnowledgeAssessments1751700000000');
