const axios = require('axios');

async function debugFamilyTasks() {
  console.log('🔍 DEBUG: INVESTIGAR TAREAS PENDIENTES DE FAMILIA1');
  console.log('=====================================================');
  
  try {
    // 1. Login como familia1
    console.log('🔐 Step 1: Login familia1@mwpanel.com...');
    const loginResponse = await axios.post('https://plataforma.mundoworld.school/api/auth/login', {
      email: 'familia1@mwpanel.com',
      password: 'familia123'
    });
    
    const token = loginResponse.data.accessToken;
    const user = loginResponse.data.user;
    
    console.log('✅ Login exitoso');
    console.log('👤 User ID:', user.id);
    console.log('🎭 Role:', user.role);
    
    // 2. Obtener información del dashboard familiar
    console.log('\n👨‍👩‍👧‍👦 Step 2: Obtener dashboard familiar...');
    const dashboardResponse = await axios.get('https://plataforma.mundoworld.school/api/families/dashboard/my-family', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    
    const familyData = dashboardResponse.data;
    console.log('📊 Family ID:', familyData.familyId);
    console.log('👶 Estudiantes encontrados:', familyData.students?.length || 0);
    
    if (familyData.students && familyData.students.length > 0) {
      console.log('\n📋 ESTUDIANTES DE LA FAMILIA:');
      familyData.students.forEach((student, index) => {
        console.log(`${index + 1}. ${student.firstName} ${student.lastName} (ID: ${student.id})`);
        console.log(`   - Curso: ${student.classGroup?.name || 'Sin curso'}`);
        console.log(`   - Nivel: ${student.educationalLevel || 'No especificado'}`);
      });
    }
    
    // 3. Para cada estudiante, verificar tareas pendientes
    if (familyData.students && familyData.students.length > 0) {
      console.log('\n📝 Step 3: Verificar tareas por estudiante...');
      
      for (let i = 0; i < familyData.students.length; i++) {
        const student = familyData.students[i];
        console.log(`\n--- Estudiante: ${student.firstName} ${student.lastName} ---`);
        
        try {
          // Obtener tareas del estudiante
          const tasksResponse = await axios.get(`https://plataforma.mundoworld.school/api/tasks/student/${student.id}`, {
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });
          
          const tasks = tasksResponse.data;
          console.log(`📚 Total tareas: ${tasks.length}`);
          
          if (tasks.length > 0) {
            // Analizar cada tarea
            let pendingTasks = 0;
            let overdueTasks = 0;
            
            tasks.forEach(task => {
              const isSubmitted = task.submissions && task.submissions.length > 0;
              const dueDate = new Date(task.dueDate);
              const now = new Date();
              const isOverdue = dueDate < now;
              
              if (!isSubmitted) {
                pendingTasks++;
                if (isOverdue) {
                  overdueTasks++;
                  console.log(`   🚨 TAREA VENCIDA: "${task.title}"`);
                  console.log(`      - Fecha límite: ${task.dueDate}`);
                  console.log(`      - Materia: ${task.subjectAssignment?.subject?.name || 'No especificada'}`);
                  console.log(`      - Estado: Sin entregar`);
                }
              }
            });
            
            console.log(`   📊 Resumen:`);
            console.log(`   - Tareas pendientes: ${pendingTasks}`);
            console.log(`   - Tareas vencidas: ${overdueTasks}`);
          } else {
            console.log(`   ℹ️  No hay tareas asignadas`);
          }
          
        } catch (taskError) {
          console.log(`   ❌ Error obteniendo tareas: ${taskError.response?.status} - ${taskError.response?.data?.message || taskError.message}`);
        }
      }
    }
    
    // 4. Verificar directamente el endpoint de alertas
    console.log('\n🚨 Step 4: Verificar endpoint de alertas directamente...');
    try {
      const alertsResponse = await axios.get('https://plataforma.mundoworld.school/api/families/alerts', {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      
      console.log('📋 Respuesta de alertas:', JSON.stringify(alertsResponse.data, null, 2));
      
      if (alertsResponse.data.totalAlerts === 0) {
        console.log('\n🤔 PROBLEMA IDENTIFICADO:');
        console.log('- Las alertas devuelven 0 a pesar de haber tareas vencidas');
        console.log('- Esto indica un problema en la lógica de generación de alertas');
        console.log('- Necesitamos investigar el servicio FamilyAlertsService');
      }
      
    } catch (alertError) {
      console.log(`❌ Error en endpoint de alertas: ${alertError.response?.status} - ${alertError.response?.data?.message || alertError.message}`);
    }
    
    // 5. Información para debugging
    console.log('\n🔧 Step 5: Información para debugging...');
    console.log('📞 Para investigar más:');
    console.log(`- Family ID: ${familyData.familyId}`);
    console.log(`- User ID: ${user.id}`);
    console.log(`- Students: ${familyData.students?.map(s => s.id).join(', ') || 'Ninguno'}`);
    
    return {
      success: true,
      familyId: familyData.familyId,
      studentsCount: familyData.students?.length || 0,
      students: familyData.students || []
    };
    
  } catch (error) {
    console.log('\n❌ ERROR EN DEBUG');
    console.log('==================');
    
    if (error.response) {
      console.log('📊 Status:', error.response.status);
      console.log('📄 Response:', JSON.stringify(error.response.data, null, 2));
    } else {
      console.log('⚠️  Error:', error.message);
    }
    
    return {
      success: false,
      error: error.response?.data || error.message
    };
  }
}

// Ejecutar debug
debugFamilyTasks()
  .then(result => {
    console.log('\n📊 DEBUG COMPLETADO:', result.success ? '✅ INFORMACIÓN OBTENIDA' : '❌ ERROR');
    process.exit(result.success ? 0 : 1);
  })
  .catch(error => {
    console.error('❌ Error fatal:', error);
    process.exit(1);
  });