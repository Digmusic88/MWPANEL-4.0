#!/usr/bin/env node
const axios = require('axios');

// Test admin dashboard API endpoints
const API_BASE = 'http://localhost:3000/api';

// Mock JWT token - you'll need to replace this with a real admin token
const TEST_TOKEN = 'Bearer your_admin_token_here';

const endpoints = [
  '/auth/me',
  '/students',
  '/teachers', 
  '/class-groups',
  '/evaluations',
  '/grades/admin/overview'
];

async function testEndpoint(endpoint) {
  console.log(`\n🧪 Testing: ${endpoint}`);
  console.log('=' .repeat(50));
  
  try {
    const response = await axios.get(`${API_BASE}${endpoint}`, {
      headers: {
        'Authorization': TEST_TOKEN,
        'Content-Type': 'application/json'
      },
      timeout: 5000
    });
    
    console.log(`✅ Status: ${response.status}`);
    console.log(`📊 Response type: ${typeof response.data}`);
    console.log(`📏 Data length: ${Array.isArray(response.data) ? response.data.length : 'Not an array'}`);
    console.log(`🔍 First few chars: ${JSON.stringify(response.data).substring(0, 100)}...`);
    
    return { success: true, data: response.data };
  } catch (error) {
    console.log(`❌ Error: ${error.message}`);
    if (error.response) {
      console.log(`📉 Status: ${error.response.status}`);
      console.log(`💬 Error data: ${JSON.stringify(error.response.data).substring(0, 200)}`);
    }
    return { success: false, error: error.message };
  }
}

async function testAll() {
  console.log('🚀 MW Panel Admin API Diagnostic Tool');
  console.log('=====================================');
  
  const results = {};
  
  for (const endpoint of endpoints) {
    results[endpoint] = await testEndpoint(endpoint);
    await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second between requests
  }
  
  console.log('\n📋 SUMMARY');
  console.log('=' .repeat(50));
  
  for (const [endpoint, result] of Object.entries(results)) {
    const status = result.success ? '✅' : '❌';
    console.log(`${status} ${endpoint}: ${result.success ? 'OK' : result.error}`);
  }
  
  console.log('\n🔍 POSSIBLE ISSUES:');
  const failed = Object.entries(results).filter(([_, result]) => !result.success);
  if (failed.length > 0) {
    failed.forEach(([endpoint, result]) => {
      console.log(`- ${endpoint}: ${result.error}`);
    });
  } else {
    console.log('- No obvious API failures detected');
    console.log('- The Promise.all() error might be related to array destructuring or response format');
  }
}

// Check if we're being run directly
if (require.main === module) {
  console.log('⚠️  NOTE: You need to replace TEST_TOKEN with a real admin JWT token');
  console.log('⚠️  Get token from browser localStorage or login via /auth/login');
  console.log('⚠️  For now, this will just test endpoint accessibility\n');
  
  testAll().catch(console.error);
}

module.exports = { testEndpoint, testAll };