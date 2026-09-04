const axios = require('axios');

async function testAlertsEndpointDirect() {
  console.log('🧪 TESTING ALERTS ENDPOINT DIRECTO');
  console.log('===================================');
  
  try {
    // 1. Login to get token
    console.log('🔐 Paso 1: Autenticación...');
    const loginResponse = await axios.post('https://plataforma.mundoworld.school/api/auth/login', {
      email: 'familia1@mwpanel.com',
      password: 'familia123'
    });
    
    const token = loginResponse.data.accessToken;
    console.log('✅ Login exitoso');
    console.log('👤 User ID:', loginResponse.data.user.id);
    console.log('📧 Email:', loginResponse.data.user.email);
    
    // 2. Test alerts endpoint
    console.log('\n📋 Paso 2: Probando endpoint de alertas...');
    const alertsResponse = await axios.get('https://plataforma.mundoworld.school/api/families/alerts', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('✅ Endpoint funcionando correctamente');
    console.log('📊 Alertas encontradas:', alertsResponse.data.totalAlerts);
    console.log('🔍 Estructura de respuesta:', JSON.stringify(alertsResponse.data, null, 2));
    
    return true;
    
  } catch (error) {
    console.log('\n❌ ERROR EN TESTING');
    console.log('===================');
    
    if (error.response) {
      console.log('📊 Status:', error.response.status);
      console.log('📄 Response:', JSON.stringify(error.response.data, null, 2));
      
      if (error.response.status === 500) {
        console.log('\n🔧 SUGERENCIAS PARA ERROR 500:');
        console.log('1. Verificar logs del backend: docker-compose logs backend');
        console.log('2. Confirmar que usuario tiene familia asociada');
        console.log('3. Verificar que FamilyAlertsService está correctamente inyectado');
      }
    } else {
      console.log('⚠️  Error general:', error.message);
    }
    
    return false;
  }
}

// Ejecutar test
testAlertsEndpointDirect()
  .then(success => {
    console.log('\n📊 RESULTADO:', success ? '✅ ÉXITO' : '❌ FALLO');
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error('❌ Error fatal:', error);
    process.exit(1);
  });