#!/usr/bin/env node

/**
 * Debug script to verify teacher assignments and fix the empty classes issue
 */

const { execSync } = require('child_process');
const fs = require('fs');

console.log('🔍 Debugging Teacher Classes Issue...\n');

// Test database connection and check assignments
try {
  console.log('📊 Checking database connection...');
  
  // Check if PostgreSQL is running
  const pgStatus = execSync('docker-compose ps postgres', { encoding: 'utf8' });
  console.log('PostgreSQL status:', pgStatus.includes('Up') ? '✅ Running' : '❌ Not running');

  // Check current academic year
  console.log('\n📅 Checking academic year...');
  const academicYearQuery = `SELECT id, name, is_current FROM academic_years WHERE is_current = true LIMIT 1;`;
  const yearResult = execSync(`docker-compose exec postgres psql -U mwpanel -d mwpanel -c "${academicYearQuery}"`, { encoding: 'utf8' });
  console.log('Current academic year:', yearResult.includes('row') ? yearResult : '⚠️ No current year found');

  // Check all teacher assignments
  console.log('\n👨‍🏫 Checking all teacher assignments...');
  const teacherQuery = `
    SELECT 
      sa.id,
      sa."teacherId" as teacher_id,
      cg.name as class_name,
      s.name as subject_name,
      s.code,
      ay.name as academic_year,
      ay.is_current,
      (SELECT COUNT(*) FROM students_class_groups scg WHERE scg."classGroupId" = cg.id) as student_count
    FROM subject_assignments sa
    JOIN class_groups cg ON sa."classGroupId" = cg.id
    JOIN subjects s ON sa."subjectId" = s.id
    LEFT JOIN academic_years ay ON sa."academicYearId" = ay.id
    ORDER BY sa."teacherId", cg.name, s.name;
  `;
  
  const assignmentsResult = execSync(`docker-compose exec postgres psql -U mwpanel -d mwpanel -c "${teacherQuery}" -t`, { encoding: 'utf8' });
  console.log('All teacher assignments:');
  console.log(assignmentsResult);

  // Check specific teacher assignments
  console.log('\n🎯 Checking for teacher 96e79ad5-b8d0-47d1-8d05-ef859fe0d808...');
  const specificTeacherQuery = `
    SELECT 
      sa.id,
      cg.name as class_name,
      s.name as subject_name,
      s.code,
      (SELECT COUNT(*) FROM students_class_groups scg WHERE scg."classGroupId" = cg.id) as student_count
    FROM subject_assignments sa
    JOIN class_groups cg ON sa."classGroupId" = cg.id
    JOIN subjects s ON sa."subjectId" = s.id
    WHERE sa."teacherId" = '96e79ad5-b8d0-47d1-8d05-ef859fe0d808';
  `;
  
  const specificResult = execSync(`docker-compose exec postgres psql -U mwpanel -d mwpanel -c "${specificTeacherQuery}" -t`, { encoding: 'utf8' });
  const assignmentsCount = (specificResult.match(/\|/g) || []).length / 3; // Rough count
  console.log(`Teacher 96e79ad5-b8d0-47d1-8d05-ef859fe0d808 has: ${assignmentsCount || 0} assignments`);

  if (assignmentsCount === 0) {
    console.log('\n❌ ISSUE FOUND: No subject assignments exist for this teacher');
    console.log('💡 SOLUTION: Need to create subject assignments for this teacher');
    
    // Provide SQL to fix the issue
    const fixSQL = `
-- Create subject assignments for the teacher
-- First, let's see what classes and subjects are available
SELECT 'Classes available:' as info, cg.id, cg.name FROM class_groups cg;
SELECT 'Subjects available:' as info, s.id, s.name, s.code FROM subjects s;

-- Insert sample assignments (adjust IDs as needed)
-- INSERT INTO subject_assignments ("teacherId", "classGroupId", "subjectId", "academicYearId") 
-- VALUES ('96e79ad5-b8d0-47d1-8d05-ef859fe0d808', 'class_group_id', 'subject_id', 'academic_year_id');
    `;
    
    console.log('\n🛠️ Fix SQL:');
    console.log(fixSQL);
  }

} catch (error) {
  console.log('⚠️ Database access issue:', error.message);
  console.log('📋 Alternative: Check if seed data includes teacher assignments');
}

// Test the actual API endpoint
try {
  console.log('\n🌐 Testing API endpoint...');
  const loginCmd = `curl -s -X POST http://localhost:3000/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"profesor@mwpanel.com","password":"profesor123"}' \
    | jq -r '.access_token' 2>/dev/null || echo "login_failed"`;
  
  const token = execSync(loginCmd, { encoding: 'utf8' }).trim();
  
  if (token !== 'login_failed' && token.length > 10) {
    console.log('✅ Login successful, token obtained');
    
    const apiCmd = `curl -s -H "Authorization: Bearer ${token}" http://localhost:3000/api/grades/teacher/my-classes \
      | jq '. | length' 2>/dev/null || echo "api_failed"`;
    
    const classCount = execSync(apiCmd, { encoding: 'utf8' }).trim();
    console.log(`API response contains ${classCount} classes`);
    
    if (classCount === '0' || classCount === 'api_failed') {
      console.log('🔍 API returns empty array - confirming no assignments');
    }
  } else {
    console.log('❌ API login failed');
  }
} catch (error) {
  console.log('⚠️ API test failed:', error.message);
}

console.log('\n✅ Debug complete. Review the findings above.');