#!/bin/bash

# ============================================
# SCRIPT DE TESTING COMPLETO - ENDPOINTS DUA
# Descripción: Verificar que todos los endpoints DUA funcionen correctamente
# Fecha: 2025-01-15
# ============================================

echo "🚀 INICIANDO TESTING COMPLETO DEL SISTEMA DUA"
echo "=============================================="

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuración
BASE_URL="http://localhost:3000/api"
HEALTH_URL="http://localhost:3000/api/health/status"
JWT_TOKEN=""
TEACHER_ID=""
STUDENT_ID=""
PROFILE_ID=""
ACCOMMODATION_ID=""

# Función para mostrar mensajes coloreados
log_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

log_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

log_error() {
    echo -e "${RED}❌ $1${NC}"
}

# Función para realizar peticiones HTTP
make_request() {
    local method=$1
    local endpoint=$2
    local data=$3
    local expected_code=$4
    
    local response=$(curl -s -w "%{http_code}" -X "$method" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $JWT_TOKEN" \
        -d "$data" \
        "$BASE_URL$endpoint")
    
    local body=$(echo "$response" | head -n -1)
    local status_code=$(echo "$response" | tail -n 1)
    
    if [[ "$status_code" == "$expected_code" ]]; then
        log_success "$method $endpoint - Status: $status_code"
        echo "$body"
    else
        log_error "$method $endpoint - Expected: $expected_code, Got: $status_code"
        echo "$body"
        return 1
    fi
}

# Función para verificar que el backend esté funcionando
check_backend() {
    log_info "Verificando estado del backend..."
    
    local response=$(curl -s -w "%{http_code}" "$HEALTH_URL")
    local status_code=$(echo "$response" | tail -n 1)
    
    if [[ "$status_code" == "200" ]]; then
        log_success "Backend funcionando correctamente"
        return 0
    else
        log_error "Backend no está funcionando (Status: $status_code)"
        return 1
    fi
}

# Función para obtener token JWT
get_jwt_token() {
    log_info "Obteniendo token JWT..."
    
    local login_data='{
        "email": "profesor@mwpanel.com",
        "password": "profesor123"
    }'
    
    local response=$(curl -s -X POST \
        -H "Content-Type: application/json" \
        -d "$login_data" \
        "$BASE_URL/auth/login")
    
    JWT_TOKEN=$(echo "$response" | grep -o '"access_token":"[^"]*' | cut -d'"' -f4)
    
    if [[ -n "$JWT_TOKEN" ]]; then
        log_success "Token JWT obtenido exitosamente"
        return 0
    else
        log_error "No se pudo obtener token JWT"
        echo "Response: $response"
        return 1
    fi
}

# Función para obtener IDs necesarios
get_required_ids() {
    log_info "Obteniendo IDs de estudiantes y profesores..."
    
    # Obtener profesor
    local teachers_response=$(make_request "GET" "/auth/profile" "" "200")
    TEACHER_ID=$(echo "$teachers_response" | grep -o '"id":"[^"]*' | head -1 | cut -d'"' -f4)
    
    # Obtener estudiante
    local students_response=$(make_request "GET" "/students" "" "200")
    STUDENT_ID=$(echo "$students_response" | grep -o '"id":"[^"]*' | head -1 | cut -d'"' -f4)
    
    if [[ -n "$TEACHER_ID" && -n "$STUDENT_ID" ]]; then
        log_success "IDs obtenidos - Teacher: $TEACHER_ID, Student: $STUDENT_ID"
        return 0
    else
        log_error "No se pudieron obtener los IDs necesarios"
        return 1
    fi
}

# Test 1: Crear perfil DUA
test_create_dua_profile() {
    echo -e "\n${BLUE}📋 TEST 1: Crear perfil DUA${NC}"
    
    local profile_data='{
        "studentId": "'$STUDENT_ID'",
        "learningStyles": {
            "visual": "high",
            "auditory": "medium",
            "kinesthetic": "low",
            "readingWriting": "medium"
        },
        "multipleIntelligences": {
            "linguistic": "high",
            "logicalMathematical": "medium",
            "spatial": "high",
            "bodilyKinesthetic": "low"
        },
        "barriersIdentified": ["Dificultad para concentrarse", "Necesita tiempo adicional"],
        "strengths": ["Excelente comprensión visual", "Buenas habilidades de comunicación"],
        "challenges": ["Distracción en ambientes ruidosos"],
        "goals": ["Mejorar la concentración"],
        "recommendedAccommodations": ["Ubicación preferencial", "Instrucciones escritas"],
        "notes": "Perfil de prueba para testing"
    }'
    
    local response=$(make_request "POST" "/dua/profiles" "$profile_data" "201")
    
    if [[ $? -eq 0 ]]; then
        PROFILE_ID=$(echo "$response" | grep -o '"id":"[^"]*' | cut -d'"' -f4)
        log_success "Perfil DUA creado con ID: $PROFILE_ID"
        return 0
    else
        log_error "Error creando perfil DUA"
        return 1
    fi
}

# Test 2: Obtener perfiles DUA
test_get_dua_profiles() {
    echo -e "\n${BLUE}📋 TEST 2: Obtener perfiles DUA${NC}"
    
    local response=$(make_request "GET" "/dua/profiles" "" "200")
    
    if [[ $? -eq 0 ]]; then
        local count=$(echo "$response" | grep -o '"id":"[^"]*' | wc -l)
        log_success "Perfiles DUA obtenidos: $count perfiles"
        return 0
    else
        log_error "Error obteniendo perfiles DUA"
        return 1
    fi
}

# Test 3: Obtener perfil DUA específico
test_get_specific_dua_profile() {
    echo -e "\n${BLUE}📋 TEST 3: Obtener perfil DUA específico${NC}"
    
    if [[ -z "$PROFILE_ID" ]]; then
        log_warning "No hay PROFILE_ID, saltando test"
        return 0
    fi
    
    local response=$(make_request "GET" "/dua/profiles/$PROFILE_ID" "" "200")
    
    if [[ $? -eq 0 ]]; then
        log_success "Perfil DUA específico obtenido"
        return 0
    else
        log_error "Error obteniendo perfil DUA específico"
        return 1
    fi
}

# Test 4: Actualizar perfil DUA
test_update_dua_profile() {
    echo -e "\n${BLUE}📋 TEST 4: Actualizar perfil DUA${NC}"
    
    if [[ -z "$PROFILE_ID" ]]; then
        log_warning "No hay PROFILE_ID, saltando test"
        return 0
    fi
    
    local update_data='{
        "notes": "Perfil actualizado durante testing",
        "goals": ["Mejorar la concentración", "Desarrollar estrategias de procesamiento"]
    }'
    
    local response=$(make_request "PATCH" "/dua/profiles/$PROFILE_ID" "$update_data" "200")
    
    if [[ $? -eq 0 ]]; then
        log_success "Perfil DUA actualizado"
        return 0
    else
        log_error "Error actualizando perfil DUA"
        return 1
    fi
}

# Test 5: Crear acomodación DUA
test_create_dua_accommodation() {
    echo -e "\n${BLUE}🔧 TEST 5: Crear acomodación DUA${NC}"
    
    if [[ -z "$PROFILE_ID" ]]; then
        log_warning "No hay PROFILE_ID, saltando test"
        return 0
    fi
    
    local accommodation_data='{
        "duaProfileId": "'$PROFILE_ID'",
        "name": "Ubicación preferencial en el aula",
        "description": "Asiento en primera fila para minimizar distracciones",
        "type": "SETTING",
        "details": {
            "setting": {
                "preferentialSeating": true,
                "reducedDistractors": true
            }
        },
        "justification": "Estudiante presenta dificultades de concentración",
        "expectedOutcomes": "Mejora en la atención sostenida"
    }'
    
    local response=$(make_request "POST" "/dua/accommodations" "$accommodation_data" "201")
    
    if [[ $? -eq 0 ]]; then
        ACCOMMODATION_ID=$(echo "$response" | grep -o '"id":"[^"]*' | cut -d'"' -f4)
        log_success "Acomodación DUA creada con ID: $ACCOMMODATION_ID"
        return 0
    else
        log_error "Error creando acomodación DUA"
        return 1
    fi
}

# Test 6: Obtener acomodaciones DUA
test_get_dua_accommodations() {
    echo -e "\n${BLUE}🔧 TEST 6: Obtener acomodaciones DUA${NC}"
    
    local response=$(make_request "GET" "/dua/accommodations" "" "200")
    
    if [[ $? -eq 0 ]]; then
        local count=$(echo "$response" | grep -o '"id":"[^"]*' | wc -l)
        log_success "Acomodaciones DUA obtenidas: $count acomodaciones"
        return 0
    else
        log_error "Error obteniendo acomodaciones DUA"
        return 1
    fi
}

# Test 7: Crear evaluación de efectividad
test_create_effectiveness_evaluation() {
    echo -e "\n${BLUE}📊 TEST 7: Crear evaluación de efectividad${NC}"
    
    if [[ -z "$ACCOMMODATION_ID" ]]; then
        log_warning "No hay ACCOMMODATION_ID, saltando test"
        return 0
    fi
    
    local evaluation_data='{
        "effectivenessRating": 4,
        "observations": "Mejora significativa en la concentración del estudiante",
        "improvements": ["Aumento en participación", "Menos distracciones"],
        "recommendations": ["Continuar con la estrategia actual"],
        "implementationEase": 5,
        "studentAcceptance": 4,
        "continuityRecommendation": "CONTINUE"
    }'
    
    local response=$(make_request "POST" "/dua/accommodations/$ACCOMMODATION_ID/effectiveness" "$evaluation_data" "201")
    
    if [[ $? -eq 0 ]]; then
        log_success "Evaluación de efectividad creada"
        return 0
    else
        log_error "Error creando evaluación de efectividad"
        return 1
    fi
}

# Test 8: Obtener estadísticas DUA
test_get_dua_statistics() {
    echo -e "\n${BLUE}📊 TEST 8: Obtener estadísticas DUA${NC}"
    
    local response=$(make_request "GET" "/dua/statistics" "" "200")
    
    if [[ $? -eq 0 ]]; then
        log_success "Estadísticas DUA obtenidas"
        return 0
    else
        log_error "Error obteniendo estadísticas DUA"
        return 1
    fi
}

# Test 9: Obtener dashboard DUA
test_get_dua_dashboard() {
    echo -e "\n${BLUE}📊 TEST 9: Obtener dashboard DUA${NC}"
    
    local response=$(make_request "GET" "/dua/dashboard" "" "200")
    
    if [[ $? -eq 0 ]]; then
        log_success "Dashboard DUA obtenido"
        return 0
    else
        log_error "Error obteniendo dashboard DUA"
        return 1
    fi
}

# Test 10: Exportar perfil DUA
test_export_dua_profile() {
    echo -e "\n${BLUE}📄 TEST 10: Exportar perfil DUA${NC}"
    
    if [[ -z "$PROFILE_ID" ]]; then
        log_warning "No hay PROFILE_ID, saltando test"
        return 0
    fi
    
    local response=$(make_request "GET" "/dua/profiles/$PROFILE_ID/export" "" "200")
    
    if [[ $? -eq 0 ]]; then
        log_success "Perfil DUA exportado"
        return 0
    else
        log_error "Error exportando perfil DUA"
        return 1
    fi
}

# Función principal
main() {
    echo "🎯 Iniciando batería de tests DUA..."
    
    # Verificaciones iniciales
    check_backend || exit 1
    get_jwt_token || exit 1
    get_required_ids || exit 1
    
    # Ejecutar tests
    local total_tests=10
    local passed_tests=0
    
    # Tests de perfiles DUA
    test_create_dua_profile && ((passed_tests++))
    test_get_dua_profiles && ((passed_tests++))
    test_get_specific_dua_profile && ((passed_tests++))
    test_update_dua_profile && ((passed_tests++))
    
    # Tests de acomodaciones DUA
    test_create_dua_accommodation && ((passed_tests++))
    test_get_dua_accommodations && ((passed_tests++))
    
    # Tests de efectividad
    test_create_effectiveness_evaluation && ((passed_tests++))
    
    # Tests de estadísticas y dashboard
    test_get_dua_statistics && ((passed_tests++))
    test_get_dua_dashboard && ((passed_tests++))
    
    # Tests de exportación
    test_export_dua_profile && ((passed_tests++))
    
    # Resumen final
    echo -e "\n=============================================="
    echo -e "${BLUE}📊 RESUMEN DE TESTING DUA${NC}"
    echo -e "=============================================="
    echo -e "Total de tests: $total_tests"
    echo -e "Tests exitosos: $passed_tests"
    echo -e "Tests fallidos: $((total_tests - passed_tests))"
    
    if [[ $passed_tests -eq $total_tests ]]; then
        echo -e "${GREEN}🎉 TODOS LOS TESTS PASARON EXITOSAMENTE!${NC}"
        echo -e "${GREEN}✅ Sistema DUA completamente funcional${NC}"
    else
        echo -e "${RED}❌ ALGUNOS TESTS FALLARON${NC}"
        echo -e "${YELLOW}⚠️  Revisar errores anteriores${NC}"
    fi
    
    echo -e "\n${BLUE}🔗 URLs importantes:${NC}"
    echo -e "• API Docs: http://localhost:3000/api/docs"
    echo -e "• Health Check: http://localhost:3000/api/health/status"
    echo -e "• DUA Profiles: http://localhost:3000/api/dua/profiles"
    echo -e "• DUA Accommodations: http://localhost:3000/api/dua/accommodations"
    
    return $((total_tests - passed_tests))
}

# Ejecutar script
main "$@"