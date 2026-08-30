CREATE TABLE IF NOT EXISTS rubric_criterion_basic_knowledge (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  "rubricCriterionId" uuid NOT NULL REFERENCES rubric_criteria(id) ON DELETE CASCADE,
  "basicKnowledgeId" uuid NOT NULL REFERENCES basic_knowledge(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'suggested',
  source varchar(16) NOT NULL DEFAULT 'ai',
  confidence numeric(4,3),
  "createdBy" uuid,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "UQ_rcbk_criterion_saber"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId", "basicKnowledgeId");
CREATE INDEX IF NOT EXISTS "IDX_rcbk_criterion"
  ON rubric_criterion_basic_knowledge ("rubricCriterionId");

INSERT INTO migrations (timestamp, name)
SELECT 1752000000000, 'CreateRubricCriterionBasicKnowledge1752000000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE name = 'CreateRubricCriterionBasicKnowledge1752000000000');
