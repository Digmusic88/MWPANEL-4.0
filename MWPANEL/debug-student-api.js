const axios = require('axios');

async function debugStudentEndpoints() {
  console.log('🔍 DEBUGGING STUDENT NOTIFICATIONS FROM INSIDE CONTAINER...');
  console.log('='.repeat(60));
  
  try {
    // Test all possible student notification endpoints
    const endpoints = [
      'http://backend:3000/api/students/notifications',
      'http://localhost:3000/api/students/notifications',
      'http://localhost:3000/students/notifications',
      'http://backend:3000/students/notifications'
    ];
    
    for (const endpoint of endpoints) {
      try {
        console.log(`\n📡 Testing endpoint: ${endpoint}`);
        const response = await axios.get(endpoint, {
          timeout: 5000,
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        console.log(`✅ Response Status: ${response.status}`);
        console.log(`📊 Response Data:`, JSON.stringify(response.data, null, 2));
        
        // Check for demo notifications
        const notifications = response.data.notifications || [];
        notifications.forEach((notif, i) => {
          console.log(`📝 Notification ${i+1}: "${notif.title}" - "${notif.description}"`);
        });
        
      } catch (error) {
        console.log(`❌ ${endpoint}: ${error.message}`);
      }
    }
    
    // Also check what the actual controller file contains right now
    console.log('\n🔍 CHECKING CONTROLLER SOURCE CODE...');
    console.log('='.repeat(60));
    
  } catch (error) {
    console.error('❌ Debug failed:', error.message);
  }
}

debugStudentEndpoints();