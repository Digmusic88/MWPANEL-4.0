/**
 * @archivo: test-family-alerts.js
 * @proposito: Prueba específica del endpoint de alertas familiares
 * @descripción: Debug del error 500 en /api/families/alerts
 */

const axios = require('axios');

const API_BASE_URL = 'https://plataforma.mundoworld.school/api';

async function testFamilyAlertsEndpoint() {
  console.log('🧪 TESTING FAMILY ALERTS ENDPOINT');
  console.log('==================================');
  
  try {
    // 1. Autenticarse
    console.log('🔐 Paso 1: Autenticación...');
    const loginResponse = await axios.post(`${API_BASE_URL}/auth/login`, {
      email: 'familia1@mwpanel.com',
      password: 'familia123'
    });
    
    const token = loginResponse.data.accessToken;
    console.log('✅ Login exitoso');
    console.log('📧 Usuario:', loginResponse.data.user.email);
    console.log('👤 Rol:', loginResponse.data.user.role);
    console.log('🆔 User ID:', loginResponse.data.user.id);
    console.log('🔑 Token:', token.substring(0, 20) + '...');
    
    // 2. Probar endpoint de alertas
    console.log('\n📋 Paso 2: Probando endpoint de alertas...');
    
    const alertsResponse = await axios.get(`${API_BASE_URL}/families/alerts`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('✅ Endpoint funcionando correctamente');
    console.log('📊 Respuesta:', JSON.stringify(alertsResponse.data, null, 2));
    
    return true;
    
  } catch (error) {
    console.log('\n❌ ERROR EN TESTING');
    console.log('===================');
    
    if (error.response) {
      console.log('📊 Status:', error.response.status);
      console.log('📄 Response:', JSON.stringify(error.response.data, null, 2));
      console.log('🔧 Headers:', JSON.stringify(error.response.headers, null, 2));
    } else if (error.request) {
      console.log('📡 Request error:', error.request);
    } else {
      console.log('⚠️  General error:', error.message);
    }
    
    console.log('\n🔍 STACK TRACE:');
    console.log(error.stack);
    
    return false;
  }
}

// Función para probar si el usuario tiene familia asociada
async function checkUserFamilyRelation() {
  console.log('\n🔍 VERIFICANDO RELACIÓN USUARIO-FAMILIA');
  console.log('======================================');
  
  try {
    // Login para obtener user ID
    const loginResponse = await axios.post(`${API_BASE_URL}/auth/login`, {
      email: 'familia1@mwpanel.com',
      password: 'familia123'
    });
    
    const userId = loginResponse.data.user.id;
    console.log('👤 Usuario ID:', userId);
    
    // Probar endpoint de dashboard familiar (que funciona)
    const token = loginResponse.data.accessToken;
    
    const dashboardResponse = await axios.get(`${API_BASE_URL}/families/dashboard/my-family`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('✅ Dashboard familiar funciona');
    console.log('📊 Familia ID del dashboard:', dashboardResponse.data.familyId || 'No especificado');
    
  } catch (error) {
    console.log('❌ Error verificando relación:', error.response?.data || error.message);
  }
}

// Ejecutar todas las pruebas
async function runAllTests() {
  console.log('🚀 INICIANDO TESTING COMPLETO DE FAMILY ALERTS');
  console.log('===============================================\n');
  
  // Test 1: Verificar relación usuario-familia
  await checkUserFamilyRelation();
  
  // Test 2: Probar endpoint específico
  const success = await testFamilyAlertsEndpoint();
  
  console.log('\n📊 RESUMEN FINAL');
  console.log('================');
  console.log(`🎯 Resultado: ${success ? '✅ ÉXITO' : '❌ FALLO'}`);
  
  if (!success) {
    console.log('\n🔧 SUGERENCIAS PARA DEBUGGING:');
    console.log('1. Verificar que FamilyAlertsService está correctamente inyectado');
    console.log('2. Revisar método findFamilyByUserId en FamiliesService');
    console.log('3. Confirmar que existen datos en familia para usuario familia1@mwpanel.com');
    console.log('4. Verificar logs del backend con docker-compose logs backend');
  }
  
  return success;
}

// Ejecutar si es llamado directamente
if (require.main === module) {
  runAllTests()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      console.error('❌ Error fatal:', error);
      process.exit(1);
    });
}

module.exports = {
  testFamilyAlertsEndpoint,
  checkUserFamilyRelation,
  runAllTests
};