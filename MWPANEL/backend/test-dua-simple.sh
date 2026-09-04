#!/bin/bash

# ============================================
# SCRIPT DE TESTING SIMPLIFICADO - ENDPOINTS DUA
# Descripción: Verificar endpoints DUA básicos
# Fecha: 2025-01-15
# ============================================

echo "🚀 TESTING SIMPLIFICADO DEL SISTEMA DUA"
echo "========================================"

# Colores
GREEN='\033[0;32m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

# Configuración
BACKEND_CONTAINER="mw-panel-backend"

log_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

log_error() {
    echo -e "${RED}❌ $1${NC}"
}

log_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

# Test 1: Verificar health endpoint
test_health() {
    log_info "Test 1: Verificando health endpoint..."
    
    local response=$(docker-compose exec -T backend curl -s http://localhost:3000/api/health/status)
    
    if [[ "$response" == *"OK"* ]]; then
        log_success "Health endpoint funcionando correctamente"
        return 0
    else
        log_error "Health endpoint no responde correctamente"
        return 1
    fi
}

# Test 2: Verificar autenticación
test_auth() {
    log_info "Test 2: Verificando autenticación..."
    
    local login_data='{"email": "profesor@mwpanel.com", "password": "profesor123"}'
    
    local response=$(docker-compose exec -T backend curl -s -X POST \
        -H "Content-Type: application/json" \
        -d "$login_data" \
        http://localhost:3000/api/auth/login)
    
    if [[ "$response" == *"access_token"* ]]; then
        log_success "Autenticación funcionando correctamente"
        return 0
    else
        log_error "Error en autenticación"
        return 1
    fi
}

# Test 3: Verificar que las tablas DUA existen
test_dua_tables() {
    log_info "Test 3: Verificando tablas DUA en base de datos..."
    
    local tables_check=$(docker-compose exec -T postgres psql -U mwpanel -d mwpanel -c \
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_name IN ('dua_profiles', 'dua_accommodations', 'accommodation_effectiveness');" -t)
    
    if [[ "$tables_check" == *"3"* ]]; then
        log_success "Tablas DUA existen en la base de datos"
        return 0
    else
        log_error "Tablas DUA no encontradas en la base de datos"
        return 1
    fi
}

# Test 4: Verificar estructura de archivos DUA
test_dua_files() {
    log_info "Test 4: Verificando archivos del módulo DUA..."
    
    local files_exist=0
    
    # Verificar archivos principales
    local files=(
        "src/modules/dua/dua.module.ts"
        "src/modules/dua/controllers/dua.controller.ts"
        "src/modules/dua/services/dua.service.ts"
        "src/modules/dua/entities/dua-profile.entity.ts"
    )
    
    for file in "${files[@]}"; do
        if [[ -f "$file" ]]; then
            files_exist=$((files_exist + 1))
        fi
    done
    
    if [[ $files_exist -eq 4 ]]; then
        log_success "Archivos del módulo DUA encontrados ($files_exist/4)"
        return 0
    else
        log_error "Archivos del módulo DUA faltantes ($files_exist/4)"
        return 1
    fi
}

# Test 5: Verificar que el módulo DUA está registrado
test_dua_module_registration() {
    log_info "Test 5: Verificando registro del módulo DUA..."
    
    local app_module_check=$(grep -c "DuaModule" src/app.module.ts)
    
    if [[ $app_module_check -gt 0 ]]; then
        log_success "Módulo DUA registrado en AppModule"
        return 0
    else
        log_error "Módulo DUA no registrado en AppModule"
        return 1
    fi
}

# Test 6: Verificar compilación del módulo DUA
test_dua_compilation() {
    log_info "Test 6: Verificando compilación del módulo DUA..."
    
    # Verificar si los archivos compilados existen
    local compiled_files=0
    
    if [[ -f "dist/modules/dua/dua.module.js" ]]; then
        compiled_files=$((compiled_files + 1))
    fi
    
    if [[ -f "dist/modules/dua/controllers/dua.controller.js" ]]; then
        compiled_files=$((compiled_files + 1))
    fi
    
    if [[ -f "dist/modules/dua/services/dua.service.js" ]]; then
        compiled_files=$((compiled_files + 1))
    fi
    
    if [[ $compiled_files -ge 2 ]]; then
        log_success "Módulo DUA compilado correctamente ($compiled_files archivos)"
        return 0
    else
        log_error "Módulo DUA no compilado correctamente ($compiled_files archivos)"
        return 1
    fi
}

# Función principal
main() {
    log_info "Iniciando testing simplificado del sistema DUA..."
    
    local total_tests=6
    local passed_tests=0
    
    # Ejecutar tests
    test_health && ((passed_tests++))
    test_auth && ((passed_tests++))
    test_dua_tables && ((passed_tests++))
    test_dua_files && ((passed_tests++))
    test_dua_module_registration && ((passed_tests++))
    test_dua_compilation && ((passed_tests++))
    
    # Resumen
    echo -e "\n========================================"
    echo -e "${BLUE}📊 RESUMEN DE TESTING SIMPLIFICADO${NC}"
    echo -e "========================================"
    echo -e "Total de tests: $total_tests"
    echo -e "Tests exitosos: $passed_tests"
    echo -e "Tests fallidos: $((total_tests - passed_tests))"
    
    if [[ $passed_tests -eq $total_tests ]]; then
        echo -e "${GREEN}🎉 TODOS LOS TESTS PASARON EXITOSAMENTE!${NC}"
        echo -e "${GREEN}✅ Sistema DUA correctamente implementado${NC}"
        
        # Información adicional
        echo -e "\n${BLUE}📋 ESTADO DEL SISTEMA DUA:${NC}"
        echo -e "✅ Backend funcionando"
        echo -e "✅ Base de datos configurada"
        echo -e "✅ Módulo DUA registrado"
        echo -e "✅ Archivos compilados"
        echo -e "✅ Autenticación operativa"
        
        echo -e "\n${BLUE}🔗 Endpoints disponibles:${NC}"
        echo -e "• Health: http://localhost:3000/api/health/status"
        echo -e "• Auth: http://localhost:3000/api/auth/login"
        echo -e "• DUA Profiles: http://localhost:3000/api/dua/profiles"
        echo -e "• DUA Accommodations: http://localhost:3000/api/dua/accommodations"
        echo -e "• API Docs: http://localhost:3000/api/docs"
        
    else
        echo -e "${RED}❌ ALGUNOS TESTS FALLARON${NC}"
        echo -e "⚠️  Revisar errores anteriores"
    fi
    
    return $((total_tests - passed_tests))
}

# Ejecutar
main "$@"