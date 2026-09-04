#!/usr/bin/env bash
set -euo pipefail

required_services=(docker nginx ssh fail2ban)
required_containers=(
  mw-panel-db-prod
  mw-panel-redis-prod
  mw-panel-backend-prod
  mw-secretaria-api
  cambridge-mocks-app
  mwbeta-db-1
  mwbeta-web-1
)

for service in "${required_services[@]}"; do
  systemctl is-active --quiet "$service"
done

for container in "${required_containers[@]}"; do
  [[ "$(docker inspect --format '{{.State.Running}}' "$container")" == "true" ]]
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")"
  [[ -z "$health" || "$health" == "healthy" ]]
done

curl --fail --silent --show-error --insecure \
  --resolve plataforma.mundoworld.school:443:127.0.0.1 \
  https://plataforma.mundoworld.school/api/health/status >/dev/null

# La beta está protegida con autenticación HTTP; 401 prueba que Nginx y la
# aplicación responden. Cualquier fallo de transporte devuelve 000.
beta_status="$(curl --silent --show-error --insecure --output /dev/null \
  --write-out '%{http_code}' --resolve beta.mundoworld.school:443:127.0.0.1 \
  https://beta.mundoworld.school/)"
[[ "$beta_status" == "401" || "$beta_status" == "200" ]]
