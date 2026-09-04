#!/bin/bash

# =============================================================================
# MW PANEL 2.0 - REINICIO RÁPIDO DEL BACKEND
# =============================================================================
# Script optimizado para reiniciar solo el backend con verificaciones completas
# =============================================================================

set -e

# Colores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

log_info() { echo -e "${BLUE}ℹ️  $1${NC}"; }
log_success() { echo -e "${GREEN}✅ $1${NC}"; }
log_warning() { echo -e "${YELLOW}⚠️  $1${NC}"; }
log_error() { echo -e "${RED}❌ $1${NC}"; }

# Verificar conexiones críticas antes del reinicio
check_dependencies() {
    log_info "Verificando dependencias críticas..."
    
    # Verificar PostgreSQL
    if ! docker-compose exec -T postgres pg_isready -U mwpanel > /dev/null 2>&1; then
        log_error "PostgreSQL no está disponible. El backend necesita la base de datos."
        exit 1
    fi
    
    # Verificar Redis
    if ! docker-compose exec -T redis redis-cli ping > /dev/null 2>&1; then
        log_error "Redis no está disponible. El backend necesita Redis para sesiones."
        exit 1
    fi
    
    log_success "Dependencias críticas verificadas"
}

# Health check inteligente del backend
wait_for_backend() {
    log_info "Esperando que el backend esté completamente listo..."
    
    local attempts=0
    local max_attempts=24  # 2 minutos
    
    while [ $attempts -lt $max_attempts ]; do
        # Verificar que el contenedor está corriendo
        if ! docker-compose ps backend | grep -q "Up"; then
            echo -ne "${RED}Backend container no está corriendo... ${attempts}/${max_attempts}${NC}\r"
            sleep 5
            ((attempts++))
            continue
        fi
        
        # Verificar health endpoint
        if docker-compose exec -T backend curl -f http://localhost:3000/api/health/status > /dev/null 2>&1; then
            echo ""
            log_success "Backend API está respondiendo correctamente"
            
            # Verificar conexión a base de datos
            if docker-compose exec -T backend curl -s http://localhost:3000/api/health/status | grep -q "OK"; then
                log_success "Backend completamente funcional"
                return 0
            fi
        fi
        
        echo -ne "${YELLOW}Esperando backend API... ${attempts}/${max_attempts}${NC}\r"
        sleep 5
        ((attempts++))
    done
    
    echo ""
    log_error "Backend no respondió en tiempo esperado"
    
    # Mostrar logs para debugging
    log_warning "Últimos logs del backend:"
    docker-compose logs --tail=15 backend
    
    return 1
}

main() {
    echo -e "${BLUE}🔄 Reiniciando Backend MW Panel...${NC}"
    echo ""
    
    # Verificar que el servicio existe
    if ! docker-compose ps backend | grep -q "backend"; then
        log_error "El servicio backend no está definido o no existe"
        exit 1
    fi
    
    # Verificar dependencias críticas
    check_dependencies
    
    # Mostrar estado actual
    log_info "Estado actual del backend:"
    docker-compose ps backend
    echo ""
    
    # Reiniciar el backend
    log_info "Reiniciando contenedor backend..."
    if docker-compose restart backend; then
        log_success "Backend reiniciado exitosamente"
    else
        log_error "Error al reiniciar el backend"
        exit 1
    fi
    
    # Esperar a que esté completamente listo
    if ! wait_for_backend; then
        log_error "El backend no pudo iniciarse correctamente"
        exit 1
    fi
    
    echo ""
    
    # Mostrar estado final
    log_info "Estado final:"
    docker-compose ps backend
    echo ""
    
    # Verificaciones adicionales
    log_info "Verificaciones finales:"
    
    # Test de conectividad con la base de datos
    if docker-compose exec -T postgres psql -U mwpanel -d mwpanel -c "SELECT COUNT(*) FROM users;" > /dev/null 2>&1; then
        echo -e "  ${GREEN}✅ Conexión a base de datos:${NC} Funcionando"
    else
        echo -e "  ${RED}❌ Conexión a base de datos:${NC} Problema detectado"
    fi
    
    # Test de autenticación
    if docker-compose exec -T backend curl -s http://localhost:3000/api/health/status > /dev/null 2>&1; then
        echo -e "  ${GREEN}✅ API Health Check:${NC} Funcionando"
    else
        echo -e "  ${RED}❌ API Health Check:${NC} No responde"
    fi
    
    echo ""
    log_info "URLs de acceso:"
    echo -e "  ${GREEN}🔧 Backend API:${NC} https://plataforma.mundoworld.school/api"
    echo -e "  ${GREEN}📊 API Docs:${NC} https://plataforma.mundoworld.school/api/docs"
    echo ""
    
    log_success "🎉 Reinicio del backend completado!"
}

# Verificar argumentos
if [ "$1" = "--help" ] || [ "$1" = "-h" ]; then
    echo "MW Panel 2.0 - Reinicio Rápido del Backend"
    echo ""
    echo "Uso: ./restart-backend.sh"
    echo ""
    echo "Este script:"
    echo "  ✅ Verifica dependencias críticas (PostgreSQL, Redis)"
    echo "  ✅ Reinicia solo el contenedor backend"
    echo "  ✅ Espera confirmación de que la API está funcionando"
    echo "  ✅ Verifica conexiones a base de datos"
    echo "  ✅ No afecta a frontend, base de datos o otros servicios"
    echo ""
    exit 0
fi

main