-- B2: quitar el único de aula para permitir compartir aula/franja (modo "avisar pero permitir")
DROP INDEX IF EXISTS "IDX_47781eaf08ab3ed2faaafd3d17";

INSERT INTO migrations (timestamp, name)
SELECT 1792500000000, 'DropScheduleClassroomUnique1792500000000'
WHERE NOT EXISTS (SELECT 1 FROM migrations WHERE timestamp = 1792500000000);
