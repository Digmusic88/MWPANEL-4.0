-- SP-D4: snapshot de competencias LOMLOE en el expediente (aditivo, no toca notas)
ALTER TABLE academic_records ADD COLUMN IF NOT EXISTS competencies jsonb;
