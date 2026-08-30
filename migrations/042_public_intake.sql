-- 042_public_intake.sql
-- Soporte para el endpoint público de preinscripción web
-- (POST /api/secretaria/public/preinscripcion).
--
-- Idempotente. NO aplicado automáticamente: lo aplica una persona con
--   docker exec -i mw-panel-db-prod psql -U mwpanel -d mwpanel < migrations/042_public_intake.sql
--
-- Único cambio de esquema estrictamente necesario: garantizar que exista el
-- tipo de documento 'otro' (ya está en el enum document_code, pero 001 no lo
-- sembró como fila). Se usa para el DNI/NIE subido por la web pública. Sin esta
-- fila, el fichero se guarda en disco igual pero NO se crea su registro en
-- secretaria.student_documents (el código lo omite con seguridad).

INSERT INTO secretaria.document_types(code, name, required_for)
VALUES ('otro', 'Otros documentos', '{}')
ON CONFLICT (code) DO NOTHING;
