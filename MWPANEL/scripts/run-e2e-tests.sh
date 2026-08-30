#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-smoke}"
SPEC="${2:-}"
BACKEND_URL="${E2E_BACKEND_URL:-http://localhost:3000}"
FRONTEND_URL="${CYPRESS_BASE_URL:-http://localhost:5173}"

check_url() {
  local label="$1"
  local url="$2"
  if ! curl --fail --silent --show-error "$url" >/dev/null; then
    echo "ERROR: $label no está disponible en $url" >&2
    exit 1
  fi
  echo "OK: $label disponible"
}

check_url "Backend" "$BACKEND_URL/api/health/status"
check_url "Frontend" "$FRONTEND_URL"

cd "$(dirname "$0")/../frontend"

case "$MODE" in
  smoke)
    npx cypress run --spec 'cypress/e2e/smoke/public-smoke.cy.ts'
    ;;
  specific)
    if [[ -z "$SPEC" ]]; then
      echo "Uso: $0 specific cypress/e2e/ruta/test.cy.ts" >&2
      exit 2
    fi
    npx cypress run --spec "$SPEC"
    ;;
  headless)
    if [[ -z "${E2E_ADMIN_EMAIL:-}" || -z "${E2E_ADMIN_PASSWORD:-}" ]]; then
      echo "ERROR: los flujos autenticados requieren credenciales E2E explícitas." >&2
      exit 2
    fi
    npx cypress run
    ;;
  open)
    npx cypress open
    ;;
  *)
    echo "Modo no válido: $MODE (smoke, specific, headless, open)" >&2
    exit 2
    ;;
esac

echo "OK: Cypress terminó sin fallos; su salida es el informe autoritativo."
