const axios = require('axios');

async function debugBothFamilies() {
  console.log('🔍 DEBUG: COMPARAR AMBAS CUENTAS FAMILIARES');
  console.log('============================================');
  
  const families = [
    { email: 'familia@mwpanel.com', password: 'familia123' },
    { email: 'familia1@mwpanel.com', password: 'familia123' }
  ];
  
  for (let i = 0; i < families.length; i++) {
    const family = families[i];
    console.log(`\n🔍 === TESTING: ${family.email} ===`);
    
    try {
      // 1. Login
      const loginResponse = await axios.post('https://plataforma.mundoworld.school/api/auth/login', {
        email: family.email,
        password: family.password
      });
      
      const token = loginResponse.data.accessToken;
      const user = loginResponse.data.user;
      
      console.log('✅ Login exitoso');
      console.log('👤 User ID:', user.id);
      
      // 2. Dashboard
      try {
        const dashboardResponse = await axios.get('https://plataforma.mundoworld.school/api/families/dashboard/my-family', {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        const familyData = dashboardResponse.data;
        console.log('📊 Family ID:', familyData.familyId || 'UNDEFINED');
        console.log('👶 Estudiantes:', familyData.students?.length || 0);
        
        if (familyData.students && familyData.students.length > 0) {
          familyData.students.forEach((student, index) => {
            console.log(`   ${index + 1}. ${student.firstName} ${student.lastName} (ID: ${student.id})`);
          });
        } else {
          console.log('   ❌ NO HAY ESTUDIANTES ASOCIADOS');
        }
        
      } catch (dashError) {
        console.log('❌ Error dashboard:', dashError.response?.status, dashError.response?.data?.message);
      }
      
      // 3. Alertas
      try {
        const alertsResponse = await axios.get('https://plataforma.mundoworld.school/api/families/alerts', {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        console.log('🚨 Total alertas:', alertsResponse.data.totalAlerts);
        
      } catch (alertError) {
        console.log('❌ Error alertas:', alertError.response?.status, alertError.response?.data?.message);
      }
      
    } catch (loginError) {
      console.log('❌ Error login:', loginError.response?.status, loginError.response?.data?.message);
    }
  }
  
  console.log('\n💡 DIAGNÓSTICO:');
  console.log('===============');
  console.log('Para que aparezcan alertas, la cuenta familiar necesita:');
  console.log('1. ✅ Usuario family válido');
  console.log('2. ✅ Familia (Family) creada en la base de datos');
  console.log('3. ✅ Estudiantes asociados a esa familia');
  console.log('4. ✅ Tareas vencidas o problemas para esos estudiantes');
  console.log('');
  console.log('🔧 PRÓXIMO PASO: Verificar qué familia tiene estudiantes reales');
}

debugBothFamilies();