#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

readonly BACKUP_ROOT="/opt/backups/mw-panel"
readonly DAILY_DIR="${BACKUP_ROOT}/daily"
readonly WEEKLY_DIR="${BACKUP_ROOT}/weekly"
readonly PROJECT_ROOT="/opt/mw-panel"
readonly DB_CONTAINER="mw-panel-db-prod"
readonly DB_USER="mwpanel"
readonly DB_NAME="mwpanel"
readonly RETENTION_DAYS=14
readonly WEEKLY_RETENTION_DAYS=14
readonly STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
readonly DUMP_PATH="${DAILY_DIR}/mwpanel-${STAMP}.dump"
readonly TMP_DUMP="${DUMP_PATH}.partial"
readonly LOCK_FILE="/run/lock/mw-panel-backup.lock"
readonly SUCCESS_MARKER="${PROJECT_ROOT}/backend/manuals/.last-backup-success"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$(dirname "$SUCCESS_MARKER")"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[INFO] Ya hay una copia en ejecución; no se inicia otra."
  exit 0
fi

cleanup_partial() {
  if [[ -f "$TMP_DUMP" ]]; then rm -f -- "$TMP_DUMP"; fi
}
trap cleanup_partial EXIT

if ! docker inspect "$DB_CONTAINER" >/dev/null 2>&1; then
  echo "[ERROR] No se encuentra el contenedor de PostgreSQL esperado."
  exit 1
fi

echo "[INFO] Creando copia PostgreSQL ${STAMP}..."
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$TMP_DUMP"
if [[ ! -s "$TMP_DUMP" ]]; then
  echo "[ERROR] PostgreSQL generó un fichero vacío."
  exit 1
fi

# Una copia no cuenta como válida si pg_restore no puede leer su catálogo.
docker exec -i "$DB_CONTAINER" pg_restore --list < "$TMP_DUMP" >/dev/null
mv -- "$TMP_DUMP" "$DUMP_PATH"
sha256sum "$DUMP_PATH" > "${DUMP_PATH}.sha256"

# Copia semanal de ficheros persistentes. Se valida leyendo el índice del tar.
weekday="$(date -u +%u)"
if [[ "$weekday" == "7" || "${MW_BACKUP_INCLUDE_FILES:-0}" == "1" ]]; then
  weekly_path="${WEEKLY_DIR}/mwpanel-files-${STAMP}.tar.gz"
  tar -C "$PROJECT_ROOT" -czf "${weekly_path}.partial" \
    --ignore-failed-read \
    backend/uploads backend/manuals backend/reports .env docker-compose.yml nginx 2>/dev/null
  tar -tzf "${weekly_path}.partial" >/dev/null
  mv -- "${weekly_path}.partial" "$weekly_path"
  sha256sum "$weekly_path" > "${weekly_path}.sha256"
fi

# Solo se purgan artefactos con nuestros prefijos y después de conservar 14 días.
find "$DAILY_DIR" -maxdepth 1 -type f \( -name 'mwpanel-*.dump' -o -name 'mwpanel-*.dump.sha256' \) -mtime +"$RETENTION_DAYS" -delete
find "$WEEKLY_DIR" -maxdepth 1 -type f \( -name 'mwpanel-files-*.tar.gz' -o -name 'mwpanel-files-*.tar.gz.sha256' \) -mtime +"$WEEKLY_RETENTION_DAYS" -delete

size="$(du -h "$DUMP_PATH" | awk '{print $1}')"
printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$SUCCESS_MARKER"
chmod 644 "$SUCCESS_MARKER"
echo "[SUCCESS] Copia verificada: ${DUMP_PATH} (${size})"
