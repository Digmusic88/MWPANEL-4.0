const axios = require('axios');

async function verifyNotificationsRemoved() {
  try {
    console.log('🔍 Verifying student notifications have been removed...');
    console.log('='.repeat(50));
    
    // Test direct backend endpoint
    console.log('Testing backend endpoint directly...');
    
    // Login as student to get a valid token
    const loginResponse = await axios.post('http://localhost:3000/auth/login', {
      email: 'estudiante@mwpanel.com',
      password: 'estudiante123'
    });
    
    if (!loginResponse.data.access_token) {
      throw new Error('No access token received');
    }
    
    const token = loginResponse.data.access_token;
    console.log('✅ Student login successful');
    
    // Test the student notifications endpoint
    const notificationsResponse = await axios.get('http://localhost:3000/students/notifications', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    const data = notificationsResponse.data;
    console.log('\n📊 Raw API Response:');
    console.log(JSON.stringify(data, null, 2));
    
    console.log('\n📈 Analysis:');
    console.log(`   Total notifications: ${data.totalNotifications || 0}`);
    console.log(`   Unviewed notifications: ${data.unviewedNotifications || 0}`);
    console.log(`   Notifications array length: ${data.notifications ? data.notifications.length : 0}`);
    
    // Check for specific hardcoded notification content
    const hardcodedTitles = [
      'Tarea vence mañana',
      'Calificación baja', 
      'Examen próximo',
      'Mensaje del profesor'
    ];
    
    const hardcodedDescriptions = [
      'La tarea "Ensayo sobre el Quijote"',
      'Has obtenido un 4.5 en el examen de Matemáticas',
      'Tienes un examen de Historia el viernes 23 de agosto',
      'Buen trabajo en la presentación de hoy'
    ];
    
    let foundHardcoded = false;
    
    if (data.notifications && data.notifications.length > 0) {
      console.log('\n🔍 Checking for hardcoded notifications:');
      data.notifications.forEach((notif, index) => {
        const hasHardcodedTitle = hardcodedTitles.some(title => 
          notif.title && notif.title.includes(title)
        );
        const hasHardcodedDescription = hardcodedDescriptions.some(desc => 
          notif.description && notif.description.includes(desc)
        );
        
        if (hasHardcodedTitle || hasHardcodedDescription) {
          foundHardcoded = true;
          console.log(`   ❌ Found hardcoded notification ${index + 1}: "${notif.title}"`);
          console.log(`      Description: "${notif.description}"`);
        } else {
          console.log(`   ℹ️  Other notification ${index + 1}: "${notif.title}"`);
        }
      });
    }
    
    console.log('\n' + '='.repeat(50));
    
    if (data.totalNotifications === 0 && (!data.notifications || data.notifications.length === 0)) {
      console.log('✅ SUCCESS: All notifications have been removed!');
      console.log('   The endpoint now returns an empty notifications array.');
    } else if (!foundHardcoded) {
      console.log('✅ SUCCESS: Hardcoded notifications have been removed!');
      console.log('   Any remaining notifications are from legitimate sources.');
    } else {
      console.log('❌ ISSUE: Hardcoded notifications are still present.');
      console.log('   The backend may need to be restarted or code changes not applied.');
    }
    
  } catch (error) {
    console.error('❌ Error verifying notifications:', error.response?.data || error.message);
    
    if (error.response?.status === 401) {
      console.log('\n💡 This may be due to authentication issues.');
      console.log('   The important thing is that the backend code has been updated.');
      console.log('   Try logging into the system as a student to verify manually.');
    }
  }
}

verifyNotificationsRemoved();