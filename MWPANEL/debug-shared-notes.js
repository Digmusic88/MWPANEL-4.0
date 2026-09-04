const { createConnection } = require('typeorm');

async function debugSharedNotes() {
  const connection = await createConnection({
    type: 'postgres',
    host: 'localhost',
    port: 5432,
    username: 'mwpanel',
    password: 'mwpanel_password',
    database: 'mwpanel',
    synchronize: false,
    logging: false,
  });

  try {
    console.log('🔍 DEBUG - Shared Notes Analysis');
    console.log('=' .repeat(50));

    // 1. Ver todas las shared notes
    const allSharedNotes = await connection.query(`
      SELECT 
        sn.id,
        sn."sharedById",
        sn."sharedWithId", 
        sn.status,
        sn."expiresAt",
        sn."sharedAt",
        u1."firstName" as "sharedByName",
        u2."firstName" as "sharedWithName",
        n.title as "noteTitle",
        n.type as "noteType"
      FROM shared_notes sn
      LEFT JOIN users u1 ON sn."sharedById" = u1.id
      LEFT JOIN users u2 ON sn."sharedWithId" = u2.id
      LEFT JOIN student_notes n ON sn."noteId" = n.id
      ORDER BY sn."sharedAt" DESC
      LIMIT 10
    `);

    console.log('📋 Recent Shared Notes (last 10):');
    allSharedNotes.forEach((note, index) => {
      const isExpired = note.expiresAt && new Date() > new Date(note.expiresAt);
      console.log(`${index + 1}. ID: ${note.id}`);
      console.log(`   Shared By: ${note.sharedByName} (ID: ${note.sharedById})`);
      console.log(`   Shared With: ${note.sharedWithName} (ID: ${note.sharedWithId})`);
      console.log(`   Note: "${note.noteTitle}" (${note.noteType})`);
      console.log(`   Status: ${note.status}`);
      console.log(`   Expires: ${note.expiresAt || 'Never'}`);
      console.log(`   Is Expired: ${isExpired ? 'YES' : 'NO'}`);
      console.log(`   Shared At: ${note.sharedAt}`);
      console.log('   ---');
    });

    // 2. Ver estudiantes activos
    console.log('\n👥 Active Students:');
    const students = await connection.query(`
      SELECT u.id, u."firstName", u."lastName", u.email, u.role
      FROM users u
      WHERE u.role = 'student' AND u."isActive" = true
      ORDER BY u."firstName"
      LIMIT 5
    `);

    students.forEach((student, index) => {
      console.log(`${index + 1}. ${student.firstName} ${student.lastName} (${student.email}) - ID: ${student.id}`);
    });

    // 3. Buscar apuntes compartidos para un usuario específico
    if (students.length > 0) {
      const testUserId = students[0].id;
      console.log(`\n🔍 Shared notes for user: ${students[0].firstName} (${testUserId})`);
      
      const userSharedNotes = await connection.query(`
        SELECT 
          sn.id,
          sn."sharedById",
          sn."sharedWithId",
          sn.status,
          n.title,
          n.type,
          CASE 
            WHEN sn."sharedById" = $1 THEN 'SENT'
            WHEN sn."sharedWithId" = $1 THEN 'RECEIVED'
            ELSE 'UNKNOWN'
          END as "relationship"
        FROM shared_notes sn
        LEFT JOIN student_notes n ON sn."noteId" = n.id
        WHERE sn."sharedById" = $1 OR sn."sharedWithId" = $1
        ORDER BY sn."sharedAt" DESC
      `, [testUserId]);

      userSharedNotes.forEach((note, index) => {
        console.log(`${index + 1}. ${note.relationship}: "${note.title}" (${note.type}) - Status: ${note.status} - ID: ${note.id}`);
      });
    }

  } catch (error) {
    console.error('❌ Debug error:', error);
  } finally {
    await connection.close();
  }
}

debugSharedNotes().catch(console.error);