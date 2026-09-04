#!/bin/bash
# Script de diagnóstico para actualización de Test Yourself

echo "=== DEBUG: Actualización de Test Yourself ==="
echo ""

# 1. Verificar que el backend está funcionando
echo "1. Verificando backend health..."
docker exec mw-panel-backend curl -s http://localhost:3000/api/health/status || echo "Backend no responde"
echo ""

# 2. Verificar logs recientes
echo "2. Logs recientes del backend (últimos 50 líneas):"
docker logs mw-panel-backend --tail 50 2>&1 | grep -E "PATCH|UPDATE|update" || echo "No hay logs de update"
echo ""

# 3. Verificar rutas de tasks
echo "3. Verificando rutas disponibles..."
echo "Buscar decoradores @Patch en tasks.controller.ts:"
grep -n "@Patch" /opt/mw-panel/backend/src/modules/tasks/tasks.controller.ts || echo "No encontrado"
echo ""

# 4. Ver estructura del método update en service
echo "4. Verificando método update en tasks.service.ts:"
grep -A 5 "async update(" /opt/mw-panel/backend/src/modules/tasks/tasks.service.ts | head -10
echo ""

echo "=== Para testing en tiempo real, ejecuta: ==="
echo "docker logs -f mw-panel-backend | grep -E 'PATCH|update|ERROR'"
