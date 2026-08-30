-- =====================================================================
-- Secretaría / MW Panel — credenciales personales para integraciones
--
-- La tabla vive en `public` porque la identidad (`public.users`) y la
-- credencial son comunes a ambas plataformas. Secretaría y MW Panel
-- validan exactamente la misma fila; nunca se guarda la clave en claro.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.integration_api_keys (
  id                    uuid PRIMARY KEY,
  owner_user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name                  varchar(80) NOT NULL,
  purpose               varchar(32) NOT NULL DEFAULT 'hermes',
  secret_hash           char(64) NOT NULL UNIQUE,
  key_prefix            varchar(80) NOT NULL,
  scopes                text[] NOT NULL DEFAULT ARRAY['teacher_panel:read']::text[],
  created_by_platform   varchar(32) NOT NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  last_used_at          timestamptz,
  last_used_platform    varchar(32),
  expires_at            timestamptz,
  revoked_at            timestamptz,
  CONSTRAINT integration_api_keys_purpose_not_blank CHECK (btrim(purpose) <> ''),
  CONSTRAINT integration_api_keys_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT integration_api_keys_scopes_not_empty CHECK (cardinality(scopes) > 0)
);

CREATE INDEX IF NOT EXISTS idx_integration_api_keys_owner_purpose
  ON public.integration_api_keys (owner_user_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_integration_api_keys_active
  ON public.integration_api_keys (owner_user_id, purpose)
  WHERE revoked_at IS NULL;

COMMENT ON TABLE public.integration_api_keys IS
  'Credenciales personales hash-only compartidas por MW Panel y Secretaría.';
COMMENT ON COLUMN public.integration_api_keys.secret_hash IS
  'SHA-256 hexadecimal (64 caracteres) de la clave completa; nunca la clave en claro.';
COMMENT ON COLUMN public.integration_api_keys.key_prefix IS
  'Fragmento no secreto para que el usuario identifique la credencial.';
