import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Shared API-key registry for MW Panel and Secretaria.
 *
 * Both backends use the same PostgreSQL database, so the credential has one
 * canonical record in public.integration_api_keys. The raw key is never stored.
 */
export class CreateIntegrationApiKeys1792710000000 implements MigrationInterface {
  name = 'CreateIntegrationApiKeys1792710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.integration_api_keys (
        id uuid PRIMARY KEY,
        owner_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        name varchar(80) NOT NULL,
        purpose varchar(32) NOT NULL DEFAULT 'hermes',
        secret_hash char(64) NOT NULL UNIQUE,
        key_prefix varchar(80) NOT NULL,
        scopes text[] NOT NULL DEFAULT ARRAY['teacher_panel:read']::text[],
        created_by_platform varchar(32) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz,
        last_used_platform varchar(32),
        expires_at timestamptz,
        revoked_at timestamptz,
        CONSTRAINT integration_api_keys_purpose_not_blank CHECK (btrim(purpose) <> ''),
        CONSTRAINT integration_api_keys_name_not_blank CHECK (btrim(name) <> ''),
        CONSTRAINT integration_api_keys_scopes_not_empty CHECK (cardinality(scopes) > 0)
      )
    `);

    // Keep this migration convergent if Secretaria created the shared table first.
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS owner_user_id uuid`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS name varchar(80)`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS purpose varchar(32) DEFAULT 'hermes'`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS secret_hash char(64)`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS key_prefix varchar(80)`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS scopes text[] DEFAULT ARRAY['teacher_panel:read']::text[]`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS created_by_platform varchar(32)`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS last_used_at timestamptz`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS last_used_platform varchar(32)`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS expires_at timestamptz`);
    await queryRunner.query(`ALTER TABLE public.integration_api_keys ADD COLUMN IF NOT EXISTS revoked_at timestamptz`);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'integration_api_keys_owner_user_id_fkey'
            AND conrelid = 'public.integration_api_keys'::regclass
        ) THEN
          ALTER TABLE public.integration_api_keys
            ADD CONSTRAINT integration_api_keys_owner_user_id_fkey
            FOREIGN KEY (owner_user_id) REFERENCES public.users(id) ON DELETE CASCADE;
        END IF;
      END $$
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS integration_api_keys_secret_hash_key
      ON public.integration_api_keys (secret_hash)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_integration_api_keys_owner_purpose
      ON public.integration_api_keys (owner_user_id, purpose, created_at DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_integration_api_keys_active
      ON public.integration_api_keys (owner_user_id, purpose)
      WHERE revoked_at IS NULL
    `);

    for (const constraint of [
      {
        name: 'integration_api_keys_purpose_not_blank',
        expression: `CHECK (btrim(purpose) <> '')`,
      },
      {
        name: 'integration_api_keys_name_not_blank',
        expression: `CHECK (btrim(name) <> '')`,
      },
      {
        name: 'integration_api_keys_scopes_not_empty',
        expression: `CHECK (cardinality(scopes) > 0)`,
      },
    ]) {
      await queryRunner.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = '${constraint.name}'
              AND conrelid = 'public.integration_api_keys'::regclass
          ) THEN
            ALTER TABLE public.integration_api_keys
              ADD CONSTRAINT ${constraint.name} ${constraint.expression};
          END IF;
        END $$
      `);
    }

    await queryRunner.query(`
      COMMENT ON TABLE public.integration_api_keys IS
      'Credenciales personales hash-only compartidas por MW Panel y Secretaria.'
    `);
    await queryRunner.query(`
      COMMENT ON COLUMN public.integration_api_keys.secret_hash IS
      'SHA-256 hexadecimal (64 caracteres) de la clave completa; nunca la clave en claro.'
    `);
    await queryRunner.query(`
      COMMENT ON COLUMN public.integration_api_keys.key_prefix IS
      'Fragmento no secreto para que el usuario identifique la credencial.'
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Intentionally left as a no-op. This table is shared with Secretaria, so
    // rolling back MW Panel must never remove credentials owned by either app.
  }
}
