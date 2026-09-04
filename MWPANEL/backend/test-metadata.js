const { Pool } = require('pg');

async function testMetadata() {
  const pool = new Pool({
    host: 'postgres',
    port: 5432,
    user: 'mwpanel',
    password: 'SoDB37BG1HtSXpgqxhIZBV51e',
    database: 'mwpanel'
  });

  try {
    console.log('🔍 Testing metadata endpoints...\n');
    
    // Test subjects
    const subjects = await pool.query('SELECT id, name FROM subjects ORDER BY name LIMIT 5');
    console.log('📚 SUBJECTS:');
    subjects.rows.forEach(subject => {
      console.log(`  - ID: ${subject.id}`);
      console.log(`    Name: ${subject.name}`);
      console.log(`    UUID valid: ${/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject.id)}`);
      console.log('');
    });

    // Test educational levels
    const levels = await pool.query('SELECT id, name FROM educational_levels ORDER BY name');
    console.log('🎓 EDUCATIONAL LEVELS:');
    levels.rows.forEach(level => {
      console.log(`  - ID: ${level.id}`);
      console.log(`    Name: ${level.name}`);
      console.log(`    UUID valid: ${/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(level.id)}`);
      console.log('');
    });

  } catch (error) {
    console.error('❌ Error:', error);
  } finally {
    await pool.end();
  }
}

testMetadata();