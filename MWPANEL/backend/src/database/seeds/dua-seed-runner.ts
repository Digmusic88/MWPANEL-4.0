/**
 * @runner: DUA Seed Runner
 * @description: Ejecutor específico para seeds DUA
 * @usage: npm run seed:dua
 */

import { DataSource } from 'typeorm';
import { seedDuaTestData } from './dua-test-data.seed';

// Configuración de la base de datos
const dataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'postgres',
  port: parseInt(process.env.DB_PORT, 10) || 5432,
  username: process.env.DB_USERNAME || 'mwpanel',
  password: process.env.DB_PASSWORD || 'mwpanel',
  database: process.env.DB_NAME || 'mwpanel',
  entities: ['dist/**/*.entity.js'],
  synchronize: false,
  logging: false,
});

async function runDuaSeed() {
  try {
    console.log('🚀 Iniciando runner de seeds DUA...');
    console.log('📡 Conectando a la base de datos...');
    
    await dataSource.initialize();
    console.log('✅ Conexión establecida');
    
    // Ejecutar seed DUA
    await seedDuaTestData(dataSource);
    
    console.log('🎉 Seeds DUA ejecutados exitosamente!');
    
  } catch (error) {
    console.error('❌ Error ejecutando seeds DUA:', error);
    process.exit(1);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
      console.log('🔌 Conexión cerrada');
    }
  }
}

// Ejecutar si es llamado directamente
if (require.main === module) {
  runDuaSeed();
}

export { runDuaSeed };