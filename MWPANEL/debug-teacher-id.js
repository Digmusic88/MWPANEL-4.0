// Debug to find the actual teacher ID
const axios = require('axios');

async function debugTeacherId() {
  try {
    console.log('🧪 Debugging teacher ID...');
    
    // Login to get user info
    const loginResponse = await axios.post('http://localhost:3000/api/auth/login', {
      email: 'profesor@mwpanel.com',
      password: 'profesor123'
    });
    
    const token = loginResponse.data.access_token;
    const user = loginResponse.data.user;
    
    console.log('✅ Login successful');
    console.log('User ID:', user.id);
    console.log('User email:', user.email);
    console.log('User role:', user.role);
    
    // Get user profile to find teacher ID
    const profileResponse = await axios.get('http://localhost:3000/api/auth/me', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    console.log('Profile:', profileResponse.data);
    
    // Now test the grades endpoint with the correct teacher ID
    const teacherId = profileResponse.data.id;
    console.log('Using teacher ID:', teacherId);
    
    const response = await axios.get('http://localhost:3000/api/grades/teacher/my-classes', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    console.log('📋 Classes found:', response.data.length);
    console.log('Data:', JSON.stringify(response.data, null, 2));
    
  } catch (error) {
    console.error('❌ Error:', error.response?.data || error.message);
  }
}

debugTeacherId();