ALTER TABLE work_basic_knowledge_assessments
  ADD COLUMN IF NOT EXISTS source varchar(16) NOT NULL DEFAULT 'manual';
