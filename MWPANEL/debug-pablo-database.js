#!/usr/bin/env node

/**
 * Debug directo en base de datos para Pablo González Ruiz
 * Analiza los datos sin pasar por la API
 */

const { Client } = require('pg');

const client = new Client({
    host: 'localhost',
    port: 5432,
    database: 'mwpanel',
    user: 'mwpanel',
    password: 'mwpanel_password'
});

const PABLO_STUDENT_ID = '1df3b922-ace5-407b-bb3d-006d7bce3127';

async function debugPabloDatabase() {
    console.log('=== DEBUG PABLO GONZÁLEZ RUIZ - BASE DE DATOS ===\n');
    
    try {
        await client.connect();
        
        // 1. Verificar datos básicos del estudiante
        console.log('1. DATOS BÁSICOS DEL ESTUDIANTE:');
        const studentQuery = `
            SELECT 
                s.id,
                s."enrollmentNumber",
                s."userId",
                up."firstName",
                up."lastName",
                u.email,
                u.role
            FROM students s
            JOIN users u ON s."userId" = u.id
            JOIN user_profiles up ON u.id = up."userId"
            WHERE s.id = $1;
        `;
        const studentResult = await client.query(studentQuery, [PABLO_STUDENT_ID]);
        
        if (studentResult.rows.length === 0) {
            console.log('❌ ESTUDIANTE NO ENCONTRADO');
            return;
        }
        
        const student = studentResult.rows[0];
        console.log(`✓ Estudiante encontrado: ${student.firstName} ${student.lastName}`);
        console.log(`   ID: ${student.id}`);
        console.log(`   User ID: ${student.userId}`);
        console.log(`   Email: ${student.email}`);
        console.log(`   Matrícula: ${student.enrollmentNumber}`);
        console.log(`   Rol: ${student.role}\n`);

        // 2. Verificar grupos de clase
        console.log('2. GRUPOS DE CLASE:');
        const classGroupQuery = `
            SELECT 
                cg.id,
                cg.name,
                el.name as educational_level,
                c.name as course
            FROM class_groups cg
            JOIN class_group_students cgs ON cg.id = cgs."classGroupId"
            LEFT JOIN educational_levels el ON cg."educationalLevelId" = el.id
            LEFT JOIN courses c ON cg."courseId" = c.id
            WHERE cgs."studentId" = $1;
        `;
        const classGroupResult = await client.query(classGroupQuery, [PABLO_STUDENT_ID]);
        
        if (classGroupResult.rows.length === 0) {
            console.log('❌ NO PERTENECE A NINGÚN GRUPO');
        } else {
            classGroupResult.rows.forEach(cg => {
                console.log(`✓ Grupo: ${cg.name}`);
                console.log(`   ID: ${cg.id}`);
                console.log(`   Nivel: ${cg.educational_level || 'N/A'}`);
                console.log(`   Curso: ${cg.course || 'N/A'}\n`);
            });
        }

        // 3. Verificar asignaciones de materias para los grupos del estudiante
        console.log('3. ASIGNACIONES DE MATERIAS:');
        const subjectAssignmentsQuery = `
            SELECT 
                sa.id as assignment_id,
                s.id as subject_id,
                s.name as subject_name,
                s.code as subject_code,
                cg.id as class_group_id,
                cg.name as class_group_name,
                t.id as teacher_id,
                up_teacher."firstName" || ' ' || up_teacher."lastName" as teacher_name
            FROM subject_assignments sa
            JOIN subjects s ON sa."subjectId" = s.id
            JOIN class_groups cg ON sa."classGroupId" = cg.id
            JOIN class_group_students cgs ON cg.id = cgs."classGroupId"
            LEFT JOIN teachers t ON sa."teacherId" = t.id
            LEFT JOIN users u_teacher ON t."userId" = u_teacher.id
            LEFT JOIN user_profiles up_teacher ON u_teacher.id = up_teacher."userId"
            WHERE cgs."studentId" = $1
            ORDER BY s.name;
        `;
        const subjectAssignmentsResult = await client.query(subjectAssignmentsQuery, [PABLO_STUDENT_ID]);
        
        if (subjectAssignmentsResult.rows.length === 0) {
            console.log('❌ NO HAY ASIGNACIONES DE MATERIAS');
        } else {
            console.log(`✓ Encontradas ${subjectAssignmentsResult.rows.length} asignaciones:`);
            subjectAssignmentsResult.rows.forEach((sa, index) => {
                console.log(`\n   ${index + 1}. ${sa.subject_name} (${sa.subject_code})`);
                console.log(`      Assignment ID: ${sa.assignment_id}`);
                console.log(`      Subject ID: ${sa.subject_id}`);
                console.log(`      Grupo: ${sa.class_group_name}`);
                console.log(`      Profesor: ${sa.teacher_name || 'No asignado'}`);
                
                if (sa.subject_name.toLowerCase().includes('lengua') || 
                    sa.subject_name.toLowerCase().includes('castellana') ||
                    sa.subject_name.toLowerCase().includes('literatura')) {
                    console.log(`      *** ESTA ES LENGUA CASTELLANA LITERATURA ***`);
                }
            });
        }

        // 4. Verificar tareas y task_submissions para Lengua Castellana Literatura
        console.log('\n\n4. TAREAS DE LENGUA CASTELLANA LITERATURA:');
        const lenguaTasks = `
            SELECT 
                t.id as task_id,
                t.title,
                t."maxPoints",
                t."isActive",
                t."rubricId",
                ts.id as submission_id,
                ts."isGraded",
                ts."finalGrade",
                ts."submittedAt",
                ts."gradedAt",
                ts."teacherFeedback",
                s.name as subject_name,
                sa.id as subject_assignment_id
            FROM tasks t
            JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
            JOIN subjects s ON sa."subjectId" = s.id
            LEFT JOIN task_submissions ts ON t.id = ts."taskId" AND ts."studentId" = $1
            WHERE (
                s.name ILIKE '%lengua%' OR 
                s.name ILIKE '%castellana%' OR 
                s.name ILIKE '%literatura%'
            )
            ORDER BY t."createdAt" DESC;
        `;
        const lenguaTasksResult = await client.query(lenguaTasks, [PABLO_STUDENT_ID]);
        
        if (lenguaTasksResult.rows.length === 0) {
            console.log('❌ NO HAY TAREAS DE LENGUA CASTELLANA LITERATURA');
        } else {
            console.log(`✓ Encontradas ${lenguaTasksResult.rows.length} tareas:`);
            lenguaTasksResult.rows.forEach((task, index) => {
                console.log(`\n   ${index + 1}. ${task.title}`);
                console.log(`      Task ID: ${task.task_id}`);
                console.log(`      Subject Assignment ID: ${task.subject_assignment_id}`);
                console.log(`      Materia: ${task.subject_name}`);
                console.log(`      Puntos máximos: ${task.maxPoints}`);
                console.log(`      Activa: ${task.isActive}`);
                console.log(`      Tiene rúbrica: ${task.rubricId ? 'Sí' : 'No'}`);
                
                if (task.submission_id) {
                    console.log(`      Submission ID: ${task.submission_id}`);
                    console.log(`      Calificada: ${task.isGraded}`);
                    console.log(`      Calificación: ${task.finalGrade}`);
                    console.log(`      Entregada: ${task.submittedAt}`);
                    console.log(`      Evaluada: ${task.gradedAt}`);
                    if (task.teacherFeedback) {
                        console.log(`      Comentarios: ${task.teacherFeedback}`);
                    }
                } else {
                    console.log(`      ❌ SIN ENTREGA (task_submission no existe)`);
                }
            });
        }

        // 5. Verificar evaluaciones de actividades
        console.log('\n\n5. EVALUACIONES DE ACTIVIDADES - LENGUA:');
        const activityAssessments = `
            SELECT 
                aa.id,
                a.name as activity_name,
                aa.value,
                aa."assessedAt",
                aa.comment,
                s.name as subject_name
            FROM activity_assessments aa
            JOIN activities a ON aa."activityId" = a.id
            JOIN subject_assignments sa ON a."subjectAssignmentId" = sa.id
            JOIN subjects s ON sa."subjectId" = s.id
            WHERE aa."studentId" = $1
            AND (
                s.name ILIKE '%lengua%' OR 
                s.name ILIKE '%castellana%' OR 
                s.name ILIKE '%literatura%'
            )
            ORDER BY aa."assessedAt" DESC;
        `;
        const activityResult = await client.query(activityAssessments, [PABLO_STUDENT_ID]);
        
        if (activityResult.rows.length === 0) {
            console.log('❌ NO HAY EVALUACIONES DE ACTIVIDADES DE LENGUA');
        } else {
            console.log(`✓ Encontradas ${activityResult.rows.length} evaluaciones de actividades:`);
            activityResult.rows.forEach((assessment, index) => {
                console.log(`\n   ${index + 1}. ${assessment.activity_name}`);
                console.log(`      Valor: ${assessment.value}`);
                console.log(`      Fecha: ${assessment.assessedAt}`);
                console.log(`      Materia: ${assessment.subject_name}`);
                if (assessment.comment) {
                    console.log(`      Comentario: ${assessment.comment}`);
                }
            });
        }

        // 6. Verificar evaluaciones de competencias
        console.log('\n\n6. EVALUACIONES DE COMPETENCIAS - LENGUA:');
        const competencyEvaluations = `
            SELECT 
                e.id,
                e."overallScore",
                e."createdAt",
                s.name as subject_name
            FROM evaluations e
            JOIN students st ON e."studentId" = st.id
            LEFT JOIN subjects s ON e."subjectId" = s.id
            WHERE st.id = $1
            AND (
                s.name ILIKE '%lengua%' OR 
                s.name ILIKE '%castellana%' OR 
                s.name ILIKE '%literatura%'
            )
            ORDER BY e."createdAt" DESC;
        `;
        const competencyResult = await client.query(competencyEvaluations, [PABLO_STUDENT_ID]);
        
        if (competencyResult.rows.length === 0) {
            console.log('❌ NO HAY EVALUACIONES DE COMPETENCIAS DE LENGUA');
        } else {
            console.log(`✓ Encontradas ${competencyResult.rows.length} evaluaciones de competencias:`);
            competencyResult.rows.forEach((evaluation, index) => {
                console.log(`\n   ${index + 1}. Evaluación ID: ${evaluation.id}`);
                console.log(`      Puntuación general: ${evaluation.overallScore}`);
                console.log(`      Fecha: ${evaluation.createdAt}`);
                console.log(`      Materia: ${evaluation.subject_name}`);
            });
        }

        // 7. Resumen diagnóstico
        console.log('\n\n7. RESUMEN DIAGNÓSTICO:');
        console.log('='.repeat(80));
        
        const lenguaAssignments = subjectAssignmentsResult.rows.filter(sa =>
            sa.subject_name.toLowerCase().includes('lengua') || 
            sa.subject_name.toLowerCase().includes('castellana') ||
            sa.subject_name.toLowerCase().includes('literatura')
        );
        
        if (lenguaAssignments.length === 0) {
            console.log('❌ PROBLEMA PRINCIPAL: No hay asignaciones de Lengua Castellana Literatura');
            console.log('   - El estudiante no está inscrito en esta materia');
            console.log('   - O la materia no está asignada a su grupo');
        } else {
            const gradedTasks = lenguaTasksResult.rows.filter(t => t.isGraded);
            const ungradedTasks = lenguaTasksResult.rows.filter(t => t.submission_id && !t.isGraded);
            const noSubmissionTasks = lenguaTasksResult.rows.filter(t => !t.submission_id);
            
            console.log(`✓ Lengua Castellana Literatura encontrada: ${lenguaAssignments[0].subject_name}`);
            console.log(`   - Assignment ID: ${lenguaAssignments[0].assignment_id}`);
            console.log(`   - Total tareas: ${lenguaTasksResult.rows.length}`);
            console.log(`   - Tareas calificadas: ${gradedTasks.length}`);
            console.log(`   - Tareas entregadas sin calificar: ${ungradedTasks.length}`);
            console.log(`   - Tareas sin entrega: ${noSubmissionTasks.length}`);
            console.log(`   - Evaluaciones actividades: ${activityResult.rows.length}`);
            console.log(`   - Evaluaciones competencias: ${competencyResult.rows.length}`);
            
            if (gradedTasks.length === 0 && activityResult.rows.length === 0 && competencyResult.rows.length === 0) {
                console.log('\n❌ CAUSA DEL "sin datos": No hay calificaciones en ninguna categoría');
                console.log('   - Sin tareas calificadas');
                console.log('   - Sin evaluaciones de actividades');
                console.log('   - Sin evaluaciones de competencias');
            } else {
                console.log('\n✓ HAY DATOS DE CALIFICACIONES - Posible error en el servicio de grades');
            }
        }

        console.log('\n=== FIN DEBUG BASE DE DATOS ===');

    } catch (error) {
        console.error('❌ ERROR:', error.message);
    } finally {
        await client.end();
    }
}

debugPabloDatabase();