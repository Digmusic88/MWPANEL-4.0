#!/usr/bin/env bash
set -euo pipefail

# Copia diaria verificable de base de datos y copia semanal de ficheros de
# producción. Los temporales nunca se consideran una copia válida.
BACKUP_DIR="/opt/mw-panel/backups"
LOG_FILE="/var/log/mw-panel-backup.log"
LOCK_FILE="/run/lock/mw-panel-backup.lock"
DB_CONTAINER="mw-panel-db-prod"
DB_NAME="mwpanel"
DB_USER="mwpanel"
STAMP="$(date +%Y%m%d_%H%M%S)"
DB_RETENTION_DAYS=14
FILES_RETENTION_COUNT=2
STATUS_FILE="/opt/mw-panel/backend/manuals/.last-backup-success"

umask 077
mkdir -p "$BACKUP_DIR"
touch "$LOG_FILE"
chmod 600 "$LOG_FILE"
exec 9>"$LOCK_FILE"
flock -n 9 || exit 0
exec >> >(tee -a "$LOG_FILE") 2>&1

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }

db_tmp="$BACKUP_DIR/.database_${STAMP}.dump.tmp"
db_file="$BACKUP_DIR/database_${STAMP}.dump"
files_tmp="$BACKUP_DIR/.files_${STAMP}.tar.gz.tmp"
files_file="$BACKUP_DIR/files_${STAMP}.tar.gz"
cleanup() { rm -f -- "$db_tmp" "$files_tmp"; }
trap cleanup EXIT

log "Iniciando copia diaria verificable"
[[ "$(docker inspect --format '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null)" == "true" ]]
docker exec "$DB_CONTAINER" pg_dump --format=custom --no-owner --no-privileges \
  --username "$DB_USER" --dbname "$DB_NAME" > "$db_tmp"
[[ -s "$db_tmp" ]]
docker exec -i "$DB_CONTAINER" pg_restore --list < "$db_tmp" >/dev/null
mv "$db_tmp" "$db_file"
sha256sum "$db_file" > "$db_file.sha256"
log "Base de datos creada y validada: $(basename "$db_file") ($(du -h "$db_file" | awk '{print $1}'))"

# Cada domingo se guarda el contenido no regenerable servido por la aplicación.
# Se conservan dos copias semanales; la base de datos mantiene 14 días.
if [[ "$(date +%u)" == "7" || "${MW_BACKUP_INCLUDE_FILES:-0}" == "1" ]]; then
  tar --create --gzip --file "$files_tmp" \
    --directory /opt/mw-panel \
    backend/uploads backend/manuals .env docker-compose.prod.yml nginx
  [[ -s "$files_tmp" ]]
  tar --list --gzip --file "$files_tmp" >/dev/null
  mv "$files_tmp" "$files_file"
  sha256sum "$files_file" > "$files_file.sha256"
  log "Ficheros creados y validados: $(basename "$files_file") ($(du -h "$files_file" | awk '{print $1}'))"
fi

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'database_*.dump' -mtime "+$DB_RETENTION_DAYS" -print0 |
  while IFS= read -r -d '' old; do
    rm -f -- "$old" "$old.sha256"
    log "Retirada copia diaria fuera de retención: $(basename "$old")"
  done

mapfile -t weekly_files < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'files_*.tar.gz' -printf '%T@ %p\n' | sort -nr | cut -d' ' -f2-)
if (( ${#weekly_files[@]} > FILES_RETENTION_COUNT )); then
  for old in "${weekly_files[@]:FILES_RETENTION_COUNT}"; do
    rm -f -- "$old" "$old.sha256"
    log "Retirada copia semanal redundante: $(basename "$old")"
  done
fi

status_tmp="${STATUS_FILE}.tmp"
printf '%s\n' "$(date --iso-8601=seconds)" > "$status_tmp"
# El backend se ejecuta sin privilegios y solo necesita leer esta fecha; el
# fichero no contiene credenciales ni nombres de copias.
chmod 644 "$status_tmp"
mv "$status_tmp" "$STATUS_FILE"
log "Copia terminada; almacenamiento de copias: $(du -sh "$BACKUP_DIR" | awk '{print $1}')"
