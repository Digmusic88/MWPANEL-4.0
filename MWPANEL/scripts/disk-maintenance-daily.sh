#!/usr/bin/env bash
# Daily disk review for MUNDOWORLD-PANEL.
# It never deletes backups, uploads, databases, Docker volumes or active images.

set -uo pipefail

PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
umask 027

LOG_FILE="/var/log/mw-panel-disk-maintenance.log"
STATE_DIR="/var/lib/mw-panel-disk-maintenance"
STATE_FILE="$STATE_DIR/last-run.state"
LOCK_FILE="/run/lock/mw-panel-disk-maintenance.lock"
ROOT_REPOSITORY="/opt"
PREVENTIVE_THRESHOLD=75
CRITICAL_THRESHOLD=90
ANOMALY_PERCENT_POINTS=8
ANOMALY_BYTES=$((8 * 1024 * 1024 * 1024))
STALE_GIT_MINUTES=120
STALE_TMP_GIT_MINUTES=10
ADMIN_EMAIL="info@mundoworld.school"
HOST_LABEL="$(hostname)"

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"
find "$STATE_DIR" -maxdepth 1 -type f -name 'alert-*' -mtime +14 -delete 2>/dev/null || true
touch "$LOG_FILE"
chmod 640 "$LOG_FILE"

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  printf '[%s] SKIP: ya hay otra revisión de disco en curso\n' "$(date '+%F %T')" >> "$LOG_FILE"
  exit 0
fi

exec >> >(tee -a "$LOG_FILE") 2>&1

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
bytes_human() {
  local value=${1:-0}
  if (( value < 0 )); then
    printf -- '-%s' "$(numfmt --to=iec-i --suffix=B "$((-value))")"
  else
    numfmt --to=iec-i --suffix=B "$value"
  fi
}

read_disk() {
  read -r DISK_SIZE DISK_USED DISK_AVAILABLE DISK_PERCENT_RAW < <(df -B1 --output=size,used,avail,pcent / | tail -n 1)
  DISK_PERCENT=${DISK_PERCENT_RAW%%%}
}

previous_used=""
previous_percent=""
if [[ -r "$STATE_FILE" ]]; then
  previous_used="$(sed -n 's/^used_bytes=//p' "$STATE_FILE" | head -n 1)"
  previous_percent="$(sed -n 's/^usage_percent=//p' "$STATE_FILE" | head -n 1)"
fi

read_disk
before_used=$DISK_USED
before_available=$DISK_AVAILABLE
before_percent=$DISK_PERCENT
growth_bytes=0
growth_points=0
anomalous_growth=0

if [[ "$previous_used" =~ ^[0-9]+$ && "$previous_percent" =~ ^[0-9]+$ ]]; then
  growth_bytes=$((before_used - previous_used))
  growth_points=$((before_percent - previous_percent))
  log "Crecimiento desde la última ejecución: $(bytes_human "$growth_bytes") (${growth_points} puntos porcentuales)"
  if (( growth_bytes >= ANOMALY_BYTES || growth_points >= ANOMALY_PERCENT_POINTS )); then
    anomalous_growth=1
    log "ALERTA: crecimiento anómalo detectado (límite: 8 GiB o 8 puntos/día)"
  fi
else
  log "Sin referencia anterior: se creará la línea base diaria"
fi

log "Inicio: ${before_percent}% usado, $(bytes_human "$before_available") disponibles"
log "Principales consumidores (máximo 20, mismo sistema de archivos):"
du -x -B1 --max-depth=2 /opt /var /root 2>/dev/null | sort -nr | head -n 20 | while read -r bytes path; do
  log "  $(bytes_human "$bytes")  $path"
done

log "Archivos individuales mayores de 1 GiB (máximo 15):"
find /opt /var /root -xdev -type f -size +1G -printf '%s %p\n' 2>/dev/null | sort -nr | head -n 15 | while read -r bytes path; do
  log "  $(bytes_human "$bytes")  $path"
done

log "Backups protegidos (solo inventario; no se eliminan):"
for backup_dir in /opt/mw-panel/backups /opt/mw-panel/local-backups /opt/mw-panel/time-machine-backups; do
  if [[ -d "$backup_dir" ]]; then
    log "  $(du -sh "$backup_dir" 2>/dev/null | awk '{print $1}')  $backup_dir"
  fi
done

log "Limpieza segura: imágenes Docker huérfanas y caché de compilación no usada"
if pgrep -f 'docker (build|buildx)|docker compose.*build|buildctl' >/dev/null 2>&1; then
  log "  Docker build activo: se omite la poda de caché"
else
  docker image prune -f 2>/dev/null | tail -n 1 | sed 's/^/[docker-images] /' || true
  docker builder prune -af 2>/dev/null | tail -n 1 | sed 's/^/[docker-builder] /' || true
fi

log "Limpieza segura: journal limitado a 500 MiB y caché descargable de APT"
journalctl --vacuum-size=500M 2>/dev/null || true
if ! pgrep -x apt >/dev/null 2>&1 && ! pgrep -x apt-get >/dev/null 2>&1 && ! pgrep -x dpkg >/dev/null 2>&1; then
  apt-get clean >/dev/null 2>&1 || true
else
  log "  APT/DPKG activo: se omite su caché"
fi

read_disk
if (( DISK_PERCENT >= PREVENTIVE_THRESHOLD )); then
  npm_cache_bytes=$(du -s -B1 /root/.npm/_cacache 2>/dev/null | awk '{print $1+0}')
  if (( npm_cache_bytes >= 2 * 1024 * 1024 * 1024 )); then
    if pgrep -f 'npm (install|ci|exec)|pnpm (install|add)|yarn (install|add)' >/dev/null 2>&1; then
      log "Caché npm grande, pero hay una instalación activa: se conserva"
    else
      log "Uso >= ${PREVENTIVE_THRESHOLD}%: limpiando $(bytes_human "$npm_cache_bytes") de caché npm regenerable"
      npm cache clean --force >/dev/null 2>&1 || true
    fi
  fi
fi

log "Revisión de temporales Git obsoletos (nunca toca packs referenciados)"
git_temp_total=$(find "$ROOT_REPOSITORY/.git/objects/pack" -maxdepth 1 -type f -name 'tmp_pack_*' -printf '%s\n' 2>/dev/null | awk '{sum += $1} END {print sum+0}')
if (( git_temp_total > 0 )); then
  log "  Temporales Git detectados: $(bytes_human "$git_temp_total")"
  if (( git_temp_total >= ANOMALY_BYTES )); then
    anomalous_growth=1
    log "  ALERTA: temporales Git superan 8 GiB"
  fi
fi
git_busy=0
if pgrep -f 'git (gc|repack|pack-objects)|git-pack-objects' >/dev/null 2>&1; then
  git_busy=1
  log "  Mantenimiento Git activo: no se retira ningún temporal"
fi
if (( git_busy == 0 )) && [[ -d "$ROOT_REPOSITORY/.git/objects/pack" ]]; then
  while IFS= read -r -d '' temp_pack; do
    if lsof "$temp_pack" >/dev/null 2>&1; then
      log "  En uso, conservado: $temp_pack"
    else
      temp_size=$(stat -c '%s' "$temp_pack" 2>/dev/null || echo 0)
      rm -- "$temp_pack"
      log "  Temporal Git obsoleto retirado: $(bytes_human "$temp_size") $temp_pack"
    fi
  done < <(find "$ROOT_REPOSITORY/.git/objects/pack" -maxdepth 1 -type f -name 'tmp_pack_*' -mmin "+$STALE_GIT_MINUTES" -print0 2>/dev/null)
fi

log "Revisión de repositorios Git temporales incompletos en /tmp"
tmp_git_total=0
tmp_git_count=0
while IFS= read -r -d '' temp_dir; do
  [[ -f "$temp_dir/index" && -f "$temp_dir/index.lock" && -d "$temp_dir/objects" ]] || continue
  temp_size=$(du -s -B1 "$temp_dir" 2>/dev/null | awk '{print $1+0}')
  tmp_git_total=$((tmp_git_total + temp_size))
  tmp_git_count=$((tmp_git_count + 1))
done < <(find /tmp -mindepth 1 -maxdepth 1 -type d -name 'tmp.*' -print0 2>/dev/null)
if (( tmp_git_count > 0 )); then
  log "  Detectados $tmp_git_count temporales de índice Git: $(bytes_human "$tmp_git_total")"
  if (( tmp_git_total >= ANOMALY_BYTES )); then
    anomalous_growth=1
    log "  ALERTA: los temporales Git de /tmp superan 8 GiB"
  fi
fi
if (( git_busy == 0 )); then
  while IFS= read -r -d '' temp_dir; do
    [[ -f "$temp_dir/index" && -f "$temp_dir/index.lock" && -d "$temp_dir/objects" ]] || continue
    if lsof +D "$temp_dir" >/dev/null 2>&1; then
      log "  En uso, conservado: $temp_dir"
      continue
    fi
    temp_size=$(du -s -B1 "$temp_dir" 2>/dev/null | awk '{print $1+0}')
    find "$temp_dir" -depth -delete 2>/dev/null || true
    if [[ ! -e "$temp_dir" ]]; then
      log "  Directorio Git temporal retirado: $(bytes_human "$temp_size") $temp_dir"
    fi
  done < <(find /tmp -mindepth 1 -maxdepth 1 -type d -name 'tmp.*' -mmin "+$STALE_TMP_GIT_MINUTES" -print0 2>/dev/null)
fi

health_failures=()
for unit in nginx docker cron; do
  if ! systemctl is-active --quiet "$unit"; then
    health_failures+=("servicio:$unit")
  fi
done

critical_containers=(
  mw-panel-db-prod
  mw-panel-redis-prod
  mw-panel-backend-prod
  mw-secretaria-api
  cambridge-mocks-app
  mwbeta-db-1
  mwbeta-web-1
)
for name in "${critical_containers[@]}"; do
  status="$(docker inspect --format '{{.State.Status}}' "$name" 2>/dev/null || true)"
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name" 2>/dev/null || true)"
  if [[ "$status" != "running" ]]; then
    health_failures+=("contenedor:$name:${status:-missing}")
  elif [[ -n "$health" && "$health" != "healthy" ]]; then
    health_failures+=("contenedor:$name:$health")
  fi
done

if ! curl -fsS --max-time 10 http://127.0.0.1:3000/api/health/status >/dev/null 2>&1; then
  health_failures+=("endpoint:backend-api")
fi

read_disk
after_used=$DISK_USED
after_available=$DISK_AVAILABLE
after_percent=$DISK_PERCENT
reclaimed=$((before_used - after_used))
(( reclaimed < 0 )) && reclaimed=0
log "Final: ${after_percent}% usado, $(bytes_human "$after_available") disponibles; recuperado $(bytes_human "$reclaimed")"

if (( ${#health_failures[@]} == 0 )); then
  log "Salud posterior: nginx, Docker, cron, contenedores y API correctos"
else
  log "ALERTA: fallos de salud posteriores: ${health_failures[*]}"
fi

state_tmp=$(mktemp "$STATE_DIR/last-run.XXXXXX")
{
  printf 'timestamp=%s\n' "$(date --iso-8601=seconds)"
  printf 'used_bytes=%s\n' "$after_used"
  printf 'usage_percent=%s\n' "$after_percent"
  printf 'available_bytes=%s\n' "$after_available"
} > "$state_tmp"
chmod 600 "$state_tmp"
mv "$state_tmp" "$STATE_FILE"

alert_level=""
alert_reason=""
if (( after_percent >= CRITICAL_THRESHOLD )); then
  alert_level="critical"
  alert_reason="disco al ${after_percent}%"
elif (( ${#health_failures[@]} > 0 )); then
  alert_level="health"
  alert_reason="fallos posteriores: ${health_failures[*]}"
elif (( anomalous_growth == 1 )); then
  alert_level="growth"
  if (( growth_bytes > 0 || growth_points > 0 )); then
    alert_reason="crecimiento diario de $(bytes_human "$growth_bytes") (${growth_points} puntos)"
  else
    alert_reason="consumo temporal anómalo detectado y limpiado"
  fi
elif (( after_percent >= PREVENTIVE_THRESHOLD )); then
  alert_level="preventive"
  alert_reason="disco al ${after_percent}% (aviso desde ${PREVENTIVE_THRESHOLD}%)"
fi

send_alert() {
  local level=$1 reason=$2 marker="$STATE_DIR/alert-${1}-$(date +%F)" shared_marker=""
  if [[ "$level" == "preventive" ]]; then
    shared_marker="/tmp/disk_alert_sent_warning_$(date +%Y%m%d)"
  elif [[ "$level" == "critical" ]]; then
    shared_marker="/tmp/disk_alert_sent_critical_$(date +%Y%m%d)"
  fi
  [[ -e "$marker" ]] && { log "Aviso $level ya enviado hoy"; return 0; }
  [[ -n "$shared_marker" && -e "$shared_marker" ]] && { log "Aviso $level ya enviado hoy por el monitor frecuente"; return 0; }
  local api_key="${RESEND_API_KEY:-$(sed -n 's/^RESEND_API_KEY=//p' /opt/mw-panel/.env | head -n 1)}"
  if [[ -z "$api_key" ]]; then
    log "No se pudo enviar aviso: RESEND_API_KEY no configurada"
    return 1
  fi
  local subject="MUNDOWORLD-PANEL: aviso de disco ($level)"
  local body="<h2>Revisión de disco: $level</h2><p><strong>Servidor:</strong> $HOST_LABEL</p><p><strong>Motivo:</strong> $reason</p><p><strong>Uso final:</strong> ${after_percent}%</p><p><strong>Disponible:</strong> $(bytes_human "$after_available")</p><p><strong>Fecha:</strong> $(date '+%F %T')</p>"
  if curl -fsS --max-time 20 -o /dev/null -X POST 'https://api.resend.com/emails' \
    -H "Authorization: Bearer $api_key" -H 'Content-Type: application/json' \
    -d "{\"from\":\"MW Panel Alerts <no-reply@mundoworld.school>\",\"to\":[\"$ADMIN_EMAIL\"],\"subject\":\"$subject\",\"html\":\"$body\"}"; then
    touch "$marker"
    chmod 600 "$marker"
    if [[ -n "$shared_marker" ]]; then
      touch "$shared_marker"
      chmod 600 "$shared_marker"
    fi
    log "Aviso $level enviado a $ADMIN_EMAIL"
  else
    log "ERROR enviando aviso $level"
    return 1
  fi
}

if [[ "${MW_DISK_SUPPRESS_ALERT:-0}" == "1" ]]; then
  log "Aviso externo suprimido: la ejecución fue invocada por el monitor frecuente"
elif [[ -n "$alert_level" ]]; then
  send_alert "$alert_level" "$alert_reason" || true
else
  log "Sin alertas: uso y crecimiento dentro de límites"
fi

log "Revisión diaria completada"
(( ${#health_failures[@]} == 0 ))
