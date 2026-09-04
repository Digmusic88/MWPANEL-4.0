/**
 * @archivo: test-direct-email.js
 * @proposito: Prueba directa del servicio de email sin autenticación
 * @descripción: Valida Resend directamente
 */

const { Resend } = require('resend');
require('dotenv').config();

// Configuración
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.EMAIL_FROM_ADDRESS || 'no-reply@mundoworld.school';
const FROM_NAME = process.env.EMAIL_FROM_NAME || 'Mundo World School';

async function testResendDirect() {
  console.log('🚀 PRUEBA DIRECTA DE RESEND');
  console.log('===========================');
  
  try {
    // Verificar API key
    if (!RESEND_API_KEY || RESEND_API_KEY === 'your-resend-api-key-here') {
      console.log('❌ API Key de Resend no configurado correctamente');
      return false;
    }
    
    console.log('✅ API Key configurado:', RESEND_API_KEY.substring(0, 8) + '...');
    console.log('📧 Email desde:', FROM_EMAIL);
    console.log('📧 Nombre desde:', FROM_NAME);
    
    // Inicializar Resend
    const resend = new Resend(RESEND_API_KEY);
    
    console.log('\n📧 Enviando email de prueba...');
    
    const emailData = {
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: 'familia@mwpanel.com',
      subject: '🧪 Email de Prueba - Sistema MW Panel',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #560797;">Email de Prueba - MW Panel</h2>
          <p>Este es un email de prueba para validar la integración con Resend.</p>
          <p><strong>Fecha:</strong> ${new Date().toLocaleString('es-ES')}</p>
          <p><strong>Sistema:</strong> MW Panel 2.0</p>
          <p><strong>Proveedor:</strong> Resend</p>
          <hr style="margin: 20px 0;">
          <p style="color: #666; font-size: 12px;">
            Este email fue generado automáticamente por el sistema de pruebas.
          </p>
        </div>
      `,
      text: `
        Email de Prueba - MW Panel
        
        Este es un email de prueba para validar la integración con Resend.
        
        Fecha: ${new Date().toLocaleString('es-ES')}
        Sistema: MW Panel 2.0
        Proveedor: Resend
        
        Este email fue generado automáticamente por el sistema de pruebas.
      `
    };
    
    // Enviar email
    const result = await resend.emails.send(emailData);
    
    console.log('✅ Email enviado exitosamente!');
    console.log('📧 ID del mensaje:', result.data.id);
    console.log('📧 Resultado completo:', JSON.stringify(result, null, 2));
    
    console.log('\n🎉 PRUEBA EXITOSA');
    console.log('================');
    console.log('✅ Resend API está funcionando correctamente');
    console.log('✅ Email enviado sin errores');
    console.log('📧 Revisa la bandeja de entrada de: familia@mwpanel.com');
    
    return true;
    
  } catch (error) {
    console.log('\n❌ ERROR EN LA PRUEBA');
    console.log('=====================');
    console.log('❌ Error:', error.message);
    console.log('❌ Detalles:', error);
    
    // Diagnóstico de errores comunes
    if (error.message.includes('401')) {
      console.log('\n🔍 DIAGNÓSTICO: API Key inválido o expirado');
    } else if (error.message.includes('forbidden')) {
      console.log('\n🔍 DIAGNÓSTICO: Dominio no verificado en Resend');
    } else if (error.message.includes('network')) {
      console.log('\n🔍 DIAGNÓSTICO: Problema de conectividad');
    }
    
    return false;
  }
}

// Función para verificar la configuración de Resend
async function checkResendConfig() {
  console.log('\n🔍 VERIFICANDO CONFIGURACIÓN');
  console.log('=============================');
  
  const checks = {
    apiKey: !!RESEND_API_KEY && RESEND_API_KEY !== 'your-resend-api-key-here',
    fromEmail: !!FROM_EMAIL && FROM_EMAIL.includes('@'),
    fromName: !!FROM_NAME && FROM_NAME.length > 0
  };
  
  console.log('✅ API Key:', checks.apiKey ? 'CONFIGURADO' : 'FALTA');
  console.log('✅ Email From:', checks.fromEmail ? 'CONFIGURADO' : 'FALTA');
  console.log('✅ Nombre From:', checks.fromName ? 'CONFIGURADO' : 'FALTA');
  
  const allGood = Object.values(checks).every(check => check === true);
  
  if (allGood) {
    console.log('✅ Toda la configuración está correcta');
  } else {
    console.log('❌ Faltan configuraciones');
  }
  
  return allGood;
}

// Ejecutar pruebas
async function runAllTests() {
  console.log('🧪 TESTING COMPLETO DE RESEND INTEGRATION');
  console.log('==========================================\n');
  
  const configOk = await checkResendConfig();
  
  if (!configOk) {
    console.log('\n❌ Configuración incompleta. No se puede continuar.');
    return false;
  }
  
  const emailSent = await testResendDirect();
  
  console.log('\n📊 RESUMEN FINAL');
  console.log('================');
  console.log(`✅ Configuración: ${configOk ? 'EXITOSA' : 'FALLIDA'}`);
  console.log(`✅ Envío de email: ${emailSent ? 'EXITOSO' : 'FALLIDO'}`);
  
  const success = configOk && emailSent;
  console.log(`\n🎯 RESULTADO: ${success ? '✅ PRUEBA EXITOSA' : '❌ PRUEBA FALLIDA'}`);
  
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
  testResendDirect,
  checkResendConfig,
  runAllTests
};
