/**
 * @archivo: test-email-integration.js
 * @proposito: Prueba completa de integración de emails con Resend
 * @descripción: Valida que el servicio de email funcione correctamente
 */

const axios = require('axios');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const API_BASE_URL = process.env.NODE_ENV === 'production' 
  ? 'https://plataforma.mundoworld.school/api'
  : 'http://localhost:3000/api';

// Credenciales de prueba
const TEST_CREDENTIALS = {
  email: 'familia@mwpanel.com',
  password: 'familia123'
};

let authToken = null;

/**
 * Función para hacer login y obtener token
 */
async function authenticate() {
  try {
    console.log('🔐 Iniciando autenticación...');
    
    const response = await axios.post(`${API_BASE_URL}/auth/login`, TEST_CREDENTIALS);
    
    if (response.data.access_token) {
      authToken = response.data.access_token;
      console.log('✅ Autenticación exitosa');
      return true;
    } else {
      console.log('❌ No se recibió token de acceso');
      return false;
    }
  } catch (error) {
    console.log('❌ Error en autenticación:', error.response?.data || error.message);
    return false;
  }
}

/**
 * Función para enviar email de prueba
 */
async function sendTestEmail() {
  try {
    console.log('📧 Enviando email de prueba...');
    
    if (!authToken) {
      console.log('❌ No hay token de autenticación disponible');
      return false;
    }
    
    const testEmailData = {
      emailType: 'immediate',
      recipientEmail: 'familia@mwpanel.com' // Email del usuario de prueba
    };
    
    const response = await axios.post(
      `${API_BASE_URL}/families/notifications/test-email`,
      testEmailData,
      {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('✅ Email de prueba enviado exitosamente');
    console.log('📧 Detalles del envío:', response.data);
    return true;
    
  } catch (error) {
    console.log('❌ Error enviando email de prueba:', error.response?.data || error.message);
    return false;
  }
}

/**
 * Función para verificar configuración del servicio de email
 */
async function checkEmailService() {
  try {
    console.log('🔍 Verificando configuración del servicio de email...');
    
    // Verificar variables de entorno
    const requiredEnvVars = ['RESEND_API_KEY', 'EMAIL_PROVIDER', 'EMAIL_FROM_ADDRESS', 'EMAIL_FROM_NAME'];
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    
    if (missingVars.length > 0) {
      console.log('❌ Variables de entorno faltantes:', missingVars);
      return false;
    }
    
    console.log('✅ Variables de entorno configuradas correctamente');
    console.log('📧 Proveedor de email:', process.env.EMAIL_PROVIDER);
    console.log('📧 Email desde:', process.env.EMAIL_FROM_ADDRESS);
    console.log('📧 Nombre desde:', process.env.EMAIL_FROM_NAME);
    
    return true;
    
  } catch (error) {
    console.log('❌ Error verificando configuración:', error.message);
    return false;
  }
}

/**
 * Función para verificar el historial de emails
 */
async function checkEmailHistory() {
  try {
    console.log('📋 Verificando historial de emails...');
    
    if (!authToken) {
      console.log('❌ No hay token de autenticación disponible');
      return false;
    }
    
    const response = await axios.get(
      `${API_BASE_URL}/families/notifications/email-history`,
      {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('✅ Historial de emails obtenido exitosamente');
    console.log('📊 Estadísticas:', {
      totalEmails: response.data.totalEmails,
      emailsToday: response.data.emailsToday,
      emailsThisWeek: response.data.emailsThisWeek,
      openRate: response.data.openRate,
      clickRate: response.data.clickRate
    });
    
    if (response.data.emails && response.data.emails.length > 0) {
      console.log('📧 Último email enviado:', response.data.emails[0]);
    }
    
    return true;
    
  } catch (error) {
    console.log('❌ Error obteniendo historial:', error.response?.data || error.message);
    return false;
  }
}

/**
 * Función principal de testing
 */
async function runEmailIntegrationTest() {
  console.log('🚀 INICIANDO PRUEBA DE INTEGRACIÓN DE EMAILS CON RESEND');
  console.log('==================================================');
  
  let testResults = {
    envConfig: false,
    authentication: false,
    sendTest: false,
    history: false
  };
  
  // 1. Verificar configuración
  testResults.envConfig = await checkEmailService();
  
  // 2. Autenticarse
  testResults.authentication = await authenticate();
  
  // 3. Enviar email de prueba
  if (testResults.authentication) {
    testResults.sendTest = await sendTestEmail();
  }
  
  // 4. Verificar historial
  if (testResults.authentication) {
    testResults.history = await checkEmailHistory();
  }
  
  console.log('\n📊 RESUMEN DE RESULTADOS:');
  console.log('==========================');
  console.log(`✅ Configuración: ${testResults.envConfig ? 'EXITOSA' : 'FALLIDA'}`);
  console.log(`✅ Autenticación: ${testResults.authentication ? 'EXITOSA' : 'FALLIDA'}`);
  console.log(`✅ Envío de email: ${testResults.sendTest ? 'EXITOSO' : 'FALLIDO'}`);
  console.log(`✅ Historial: ${testResults.history ? 'EXITOSO' : 'FALLIDO'}`);
  
  const totalTests = Object.keys(testResults).length;
  const passedTests = Object.values(testResults).filter(result => result === true).length;
  const successRate = (passedTests / totalTests) * 100;
  
  console.log(`\n🎯 TASA DE ÉXITO: ${successRate.toFixed(1)}% (${passedTests}/${totalTests} pruebas)`);
  
  if (successRate === 100) {
    console.log('🎉 ¡TODAS LAS PRUEBAS PASARON! El sistema de emails está funcionando correctamente.');
  } else {
    console.log('⚠️  Algunas pruebas fallaron. Revisa los logs anteriores para más detalles.');
  }
  
  console.log('\n📧 NOTA: Si el email se envió correctamente, revisa tu bandeja de entrada.');
  console.log('📧 Email de prueba enviado a:', TEST_CREDENTIALS.email);
  
  return successRate === 100;
}

// Ejecutar las pruebas
if (require.main === module) {
  runEmailIntegrationTest()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      console.error('❌ Error fatal en las pruebas:', error);
      process.exit(1);
    });
}

module.exports = {
  runEmailIntegrationTest,
  authenticate,
  sendTestEmail,
  checkEmailService,
  checkEmailHistory
};