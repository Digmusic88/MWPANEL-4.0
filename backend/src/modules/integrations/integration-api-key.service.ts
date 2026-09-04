import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { DataSource, EntityManager } from "typeorm";

export const HERMES_PURPOSE = "hermes";
export const TEACHER_PANEL_READ_SCOPE = "teacher_panel:read";
export const SECRETARIA_PLATFORM = "secretaria";
export const MAX_ACTIVE_HERMES_KEYS = 10;

const KEY_PATTERN =
  /^mwpk_v1_([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})_([A-Za-z0-9_-]{43})$/i;

export interface ParsedIntegrationApiKey {
  id: string;
  secret: string;
}

export interface IntegrationPrincipal {
  apiKeyId: string;
  ownerUserId: string;
  email: string | null;
  scopes: string[];
  secretariaTeacherId: string | null;
}

export interface IntegrationApiKeyMetadata {
  id: string;
  name: string;
  purpose: string;
  keyPrefix: string;
  scopes: string[];
  createdByPlatform: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  lastUsedPlatform: string | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  active: boolean;
}

export interface CreatedIntegrationApiKey extends IntegrationApiKeyMetadata {
  /** Se devuelve una sola vez. La base de datos conserva únicamente su SHA-256. */
  key: string;
}

export function parseIntegrationApiKey(
  raw: string,
): ParsedIntegrationApiKey | null {
  const match = KEY_PATTERN.exec(raw);
  if (!match) return null;
  return { id: match[1].toLowerCase(), secret: match[2] };
}

export function hashIntegrationApiKey(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function generateIntegrationApiKey(): {
  id: string;
  raw: string;
  secretHash: string;
  keyPrefix: string;
} {
  const id = randomUUID();
  const secret = randomBytes(32).toString("base64url");
  const keyPrefix = `mwpk_v1_${id}_`;
  const raw = `${keyPrefix}${secret}`;
  return { id, raw, secretHash: hashIntegrationApiKey(raw), keyPrefix };
}

function hashesMatch(actualHex: string, expectedHex: string): boolean {
  if (
    !/^[0-9a-f]{64}$/i.test(actualHex) ||
    !/^[0-9a-f]{64}$/i.test(expectedHex)
  )
    return false;
  return timingSafeEqual(
    Buffer.from(actualHex, "hex"),
    Buffer.from(expectedHex, "hex"),
  );
}

@Injectable()
export class IntegrationApiKeyService {
  private readonly logger = new Logger(IntegrationApiKeyService.name);

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private async requireActiveTeacher(
    userId: string,
    manager: DataSource | EntityManager = this.ds,
  ): Promise<void> {
    const rows = await manager.query(
      `SELECT 1
         FROM public.users u
        WHERE u.id=$1 AND u."isActive"=true AND u.role::text='teacher'
        LIMIT 1`,
      [userId],
    );
    if (!rows[0])
      throw new ForbiddenException(
        "Solo un profesor activo puede gestionar claves de integración",
      );
  }

  async listForTeacher(userId: string): Promise<IntegrationApiKeyMetadata[]> {
    await this.requireActiveTeacher(userId);
    return this.ds.query(
      `SELECT k.id, k.name, k.purpose, k.key_prefix AS "keyPrefix", k.scopes,
              k.created_by_platform AS "createdByPlatform", k.created_at AS "createdAt",
              k.last_used_at AS "lastUsedAt", k.last_used_platform AS "lastUsedPlatform",
              k.expires_at AS "expiresAt", k.revoked_at AS "revokedAt",
              (k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at > now())) AS active
         FROM public.integration_api_keys k
        WHERE k.owner_user_id=$1 AND k.purpose=$2
        ORDER BY k.created_at DESC
        LIMIT 100`,
      [userId, HERMES_PURPOSE],
    );
  }

  async createForTeacher(
    userId: string,
    requestedName?: string,
  ): Promise<CreatedIntegrationApiKey> {
    const name = (requestedName || "Hermes").trim() || "Hermes";
    const generated = generateIntegrationApiKey();

    const metadata = await this.ds.transaction(async (manager) => {
      // Bloquea la identidad, no la tabla de claves: dos POST simultáneos de
      // cualquiera de las dos plataformas no pueden superar el máximo activo.
      const users = await manager.query(
        `SELECT u.id
           FROM public.users u
          WHERE u.id=$1 AND u."isActive"=true AND u.role::text='teacher'
          FOR UPDATE`,
        [userId],
      );
      if (!users[0])
        throw new ForbiddenException(
          "Solo un profesor activo puede gestionar claves de integración",
        );

      const countRows = await manager.query(
        `SELECT count(*)::int AS n
           FROM public.integration_api_keys
          WHERE owner_user_id=$1 AND purpose=$2 AND revoked_at IS NULL
            AND (expires_at IS NULL OR expires_at > now())`,
        [userId, HERMES_PURPOSE],
      );
      if (Number(countRows[0]?.n || 0) >= MAX_ACTIVE_HERMES_KEYS) {
        throw new ConflictException(
          `Ya tienes ${MAX_ACTIVE_HERMES_KEYS} claves activas; revoca una antes de crear otra`,
        );
      }

      const rows = await manager.query(
        `INSERT INTO public.integration_api_keys
           (id, owner_user_id, name, purpose, secret_hash, key_prefix, scopes, created_by_platform)
         VALUES ($1,$2,$3,$4,$5,$6,$7::text[],$8)
         RETURNING id, name, purpose, key_prefix AS "keyPrefix", scopes,
                   created_by_platform AS "createdByPlatform", created_at AS "createdAt",
                   last_used_at AS "lastUsedAt", last_used_platform AS "lastUsedPlatform",
                   expires_at AS "expiresAt", revoked_at AS "revokedAt", true AS active`,
        [
          generated.id,
          userId,
          name,
          HERMES_PURPOSE,
          generated.secretHash,
          generated.keyPrefix,
          [TEACHER_PANEL_READ_SCOPE],
          SECRETARIA_PLATFORM,
        ],
      );
      return rows[0] as IntegrationApiKeyMetadata;
    });

    return { ...metadata, key: generated.raw };
  }

  async revokeForTeacher(
    userId: string,
    keyId: string,
  ): Promise<{ ok: true; id: string }> {
    await this.requireActiveTeacher(userId);
    const rows = await this.ds.query(
      `UPDATE public.integration_api_keys
          SET revoked_at=COALESCE(revoked_at, now())
        WHERE id=$1 AND owner_user_id=$2 AND purpose=$3
        RETURNING id`,
      [keyId, userId, HERMES_PURPOSE],
    );
    if (!rows[0])
      throw new NotFoundException("Clave de integración no encontrada");
    return { ok: true, id: rows[0].id };
  }

  async authenticate(raw: string): Promise<IntegrationPrincipal> {
    const parsed = parseIntegrationApiKey(raw);
    if (!parsed) throw new UnauthorizedException("Clave API inválida");

    const rows = await this.ds.query(
      `SELECT k.id, k.owner_user_id AS "ownerUserId", k.secret_hash AS "secretHash", k.scopes,
              u.email
         FROM public.integration_api_keys k
         JOIN public.users u ON u.id=k.owner_user_id
        WHERE k.id=$1 AND k.purpose=$2 AND k.revoked_at IS NULL
          AND (k.expires_at IS NULL OR k.expires_at > now())
          AND u."isActive"=true AND u.role::text='teacher'
        LIMIT 1`,
      [parsed.id, HERMES_PURPOSE],
    );
    const row = rows[0];
    const calculatedHash = hashIntegrationApiKey(raw);
    if (!row || !hashesMatch(String(row.secretHash || ""), calculatedHash)) {
      throw new UnauthorizedException("Clave API inválida");
    }
    const scopes: string[] = Array.isArray(row.scopes) ? row.scopes : [];
    if (!scopes.includes(TEACHER_PANEL_READ_SCOPE)) {
      throw new ForbiddenException(
        "La clave no permite leer el panel de profesor",
      );
    }

    const teachers = await this.ds.query(
      `SELECT t.id
         FROM secretaria.teachers t
         JOIN secretaria.staff_roles sr
           ON sr.user_id=t.user_id AND sr.role='secretaria_teacher'
        WHERE t.user_id=$1 AND t.is_active=true
        ORDER BY t.created_at, t.id
        LIMIT 1`,
      [row.ownerUserId],
    );

    // Es telemetría de la credencial, no parte de la autorización. Se limita a
    // una escritura cada cinco minutos para que el polling de Hermes no castigue la BD.
    try {
      await this.ds.query(
        `UPDATE public.integration_api_keys
            SET last_used_at=now(), last_used_platform=$2
          WHERE id=$1
            AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes')`,
        [row.id, SECRETARIA_PLATFORM],
      );
    } catch (error: any) {
      this.logger.warn(
        `No se pudo actualizar last_used_at de la clave ${row.id}: ${error?.message || "error"}`,
      );
    }

    return {
      apiKeyId: row.id,
      ownerUserId: row.ownerUserId,
      email: row.email || null,
      scopes,
      secretariaTeacherId: teachers[0]?.id || null,
    };
  }
}
