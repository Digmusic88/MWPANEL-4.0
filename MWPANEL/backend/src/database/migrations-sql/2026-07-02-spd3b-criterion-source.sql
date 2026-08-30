-- SP-D3b: distinguir criterio puesto a mano vs derivado de la nota
ALTER TABLE criterion_assessments ADD COLUMN IF NOT EXISTS source varchar(20) NOT NULL DEFAULT 'manual';
