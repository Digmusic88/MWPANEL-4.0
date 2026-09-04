// Debug script to test backend TSX processing directly
const axios = require('axios');

const API_BASE_URL = 'https://plataforma.mundoworld.school/api';

// Simple TSX with React state that should work
const testCode = `
import React, { useState } from 'react';

const TestComponent = () => {
  const [flipped, setFlipped] = useState(false);
  
  const handleFlip = () => {
    setFlipped(!flipped);
  };
  
  return (
    <div>
      <p>{flipped ? 'Flipped!' : 'Not flipped'}</p>
      <button onClick={handleFlip}>Toggle</button>
    </div>
  );
};

export default TestComponent;
`;

async function testBackendTsx() {
  try {
    // Login first
    console.log('🔐 Logging in...');
    const loginResponse = await axios.post(`${API_BASE_URL}/auth/login`, {
      email: 'profesor@mwpanel.com',
      password: 'profesor123'
    });

    if (!loginResponse.data?.accessToken) {
      console.log('❌ Login failed');
      return;
    }

    const token = loginResponse.data.accessToken;
    console.log('✅ Login successful');

    // Test backend processing
    console.log('\n🧪 Testing backend TSX processing...');
    console.log('📝 Test code contains setFlipped:', testCode.includes('setFlipped'));
    console.log('📝 Test code contains handleFlip:', testCode.includes('handleFlip'));
    
    const response = await axios.post(
      `${API_BASE_URL}/lessons/tsx/test`,
      {
        sourceCode: testCode,
        props: {},
        config: {
          timeout: 5000,
          validationMode: 'bypassed'
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('\n📊 BACKEND RESULT:');
    console.log('✅ Success:', response.data.success ? 'YES' : 'NO');
    
    if (response.data.success) {
      console.log('📤 Output generated!');
      console.log('⏱️  Execution time:', response.data.executionTime, 'ms');
    } else {
      console.log('❌ Error:', response.data.error);
      console.log('⏱️  Execution time:', response.data.executionTime, 'ms');
      
      if (response.data.error.includes('setFlipped')) {
        console.log('\n🚨 SETFLIPPED ERROR CONFIRMED IN BACKEND!');
        console.log('❌ Backend processing is removing React state functions');
      }
    }

  } catch (error) {
    console.log('💥 Request failed:', error.message);
    if (error.response?.data) {
      console.log('📄 Error details:', JSON.stringify(error.response.data, null, 2));
    }
  }
}

console.log('🎯 Backend TSX Debug Test');
console.log('📅 Time:', new Date().toLocaleString());
testBackendTsx();