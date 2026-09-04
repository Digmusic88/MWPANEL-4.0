#!/usr/bin/env node

/**
 * Debug específico para Pablo González Ruiz
 * Simula exactamente la llamada /api/grades/my-grades
 */

const axios = require('axios');

// Configuración
const API_BASE = 'https://plataforma.mundoworld.school/api';
const PABLO_EMAIL = 'estudiante@mwpanel.com';
const PABLO_PASSWORD = 'estudiante123';
const PABLO_STUDENT_ID = '1df3b922-ace5-407b-bb3d-006d7bce3127';

// Configurar axios para manejar errores de SSL en desarrollo
process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = 0;

async function debugPabloGrades() {
    console.log('=== DEBUG PABLO GONZÁLEZ RUIZ - GRADES ===\n');
    
    try {
        // 1. Login como Pablo
        console.log('1. Autenticando como Pablo González Ruiz...');
        const loginResponse = await axios.post(`${API_BASE}/auth/login`, {
            email: PABLO_EMAIL,
            password: PABLO_PASSWORD
        });

        const token = loginResponse.data.access_token;
        const userInfo = loginResponse.data.user;
        
        console.log('✓ Login exitoso');
        console.log(`   Usuario ID: ${userInfo.id}`);
        console.log(`   Rol: ${userInfo.role}`);
        console.log(`   Nombre: ${userInfo.profile.firstName} ${userInfo.profile.lastName}\n`);

        // 2. Simular la llamada exacta del frontend: /api/grades/my-grades
        console.log('2. Llamando a /api/grades/my-grades...');
        const gradesResponse = await axios.get(`${API_BASE}/grades/my-grades`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        const gradesData = gradesResponse.data;
        
        console.log('✓ Respuesta recibida');
        console.log(`   Status: ${gradesResponse.status}`);
        console.log(`   Student ID devuelto: ${gradesData.student.id}`);
        console.log(`   Nombre: ${gradesData.student.firstName} ${gradesData.student.lastName}`);
        console.log(`   Grupo: ${gradesData.student.classGroup ? gradesData.student.classGroup.name : 'N/A'}`);
        console.log(`   Nivel: ${gradesData.student.educationalLevel ? gradesData.student.educationalLevel.name : 'N/A'}\n`);

        // 3. Analizar el resumen general
        console.log('3. RESUMEN GENERAL:');
        console.log(`   Promedio general: ${gradesData.summary.overallAverage}`);
        console.log(`   Total asignaturas: ${gradesData.summary.totalSubjects}`);
        console.log(`   Items calificados: ${gradesData.summary.totalGradedItems}`);
        console.log(`   Tareas pendientes: ${gradesData.summary.totalPendingTasks}\n`);

        // 4. Analizar cada asignatura
        console.log('4. DESGLOSE POR ASIGNATURA:');
        console.log('='.repeat(80));
        
        if (gradesData.subjectGrades && gradesData.subjectGrades.length > 0) {
            gradesData.subjectGrades.forEach((subject, index) => {
                console.log(`\n   ${index + 1}. ${subject.subjectName} (${subject.subjectCode})`);
                console.log(`      ID: ${subject.subjectId}`);
                console.log(`      Promedio general: ${subject.averageGrade}`);
                console.log(`      Promedio tareas: ${subject.taskAverage}`);
                console.log(`      Promedio actividades: ${subject.activityAverage}`);
                console.log(`      Promedio competencias: ${subject.competencyAverage}`);
                console.log(`      Tareas calificadas: ${subject.gradedTasks}`);
                console.log(`      Tareas pendientes: ${subject.pendingTasks}`);
                console.log(`      Evaluaciones actividades: ${subject.activityAssessments}`);
                console.log(`      Última actualización: ${subject.lastUpdated}`);
                
                // Buscar específicamente Lengua Castellana Literatura
                if (subject.subjectName.toLowerCase().includes('lengua') || 
                    subject.subjectName.toLowerCase().includes('castellana') ||
                    subject.subjectName.toLowerCase().includes('literatura')) {
                    console.log(`      *** ESTA ES LENGUA CASTELLANA LITERATURA ***`);
                    console.log(`      *** Promedio: ${subject.averageGrade} ***`);
                }
            });
        } else {
            console.log('   ❌ NO SE ENCONTRARON ASIGNATURAS');
        }

        // 5. Analizar calificaciones recientes
        console.log('\n\n5. CALIFICACIONES RECIENTES:');
        console.log('='.repeat(80));
        
        if (gradesData.recentGrades && gradesData.recentGrades.length > 0) {
            gradesData.recentGrades.forEach((grade, index) => {
                console.log(`\n   ${index + 1}. ${grade.title} (${grade.type})`);
                console.log(`      ID: ${grade.id}`);
                console.log(`      Calificación: ${grade.grade}/${grade.maxGrade}`);
                console.log(`      Materia: ${grade.subject ? grade.subject.name : 'N/A'}`);
                console.log(`      Fecha: ${grade.gradedAt}`);
                if (grade.feedback) {
                    console.log(`      Comentarios: ${grade.feedback}`);
                }
                
                // Marcar si es de Lengua Castellana Literatura
                if (grade.subject && (
                    grade.subject.name.toLowerCase().includes('lengua') || 
                    grade.subject.name.toLowerCase().includes('castellana') ||
                    grade.subject.name.toLowerCase().includes('literatura')
                )) {
                    console.log(`      *** ESTA ES DE LENGUA CASTELLANA LITERATURA ***`);
                }
            });
        } else {
            console.log('   ❌ NO SE ENCONTRARON CALIFICACIONES RECIENTES');
        }

        // 6. Buscar específicamente datos de Lengua Castellana Literatura
        console.log('\n\n6. ANÁLISIS ESPECÍFICO LENGUA CASTELLANA LITERATURA:');
        console.log('='.repeat(80));
        
        const lenguaSubject = gradesData.subjectGrades ? gradesData.subjectGrades.find(s => 
            s.subjectName.toLowerCase().includes('lengua') || 
            s.subjectName.toLowerCase().includes('castellana') ||
            s.subjectName.toLowerCase().includes('literatura')
        ) : null;
        
        if (lenguaSubject) {
            console.log(`✓ ENCONTRADA: ${lenguaSubject.subjectName}`);
            console.log(`   ID: ${lenguaSubject.subjectId}`);
            console.log(`   Promedio: ${lenguaSubject.averageGrade}`);
            console.log(`   Estado: ${lenguaSubject.averageGrade === 'sin datos' ? '❌ SIN DATOS' : '✓ CON DATOS'}`);
            
            if (lenguaSubject.averageGrade === 'sin datos') {
                console.log(`\n   DETALLES DIAGNÓSTICO:`);
                console.log(`   - Tareas calificadas: ${lenguaSubject.gradedTasks}`);
                console.log(`   - Tareas pendientes: ${lenguaSubject.pendingTasks}`);
                console.log(`   - Promedio tareas: ${lenguaSubject.taskAverage}`);
                console.log(`   - Promedio actividades: ${lenguaSubject.activityAverage}`);
                console.log(`   - Promedio competencias: ${lenguaSubject.competencyAverage}`);
                console.log(`\n   POSIBLES CAUSAS:`);
                console.log(`   - Todas las tareas no están calificadas`);
                console.log(`   - No hay actividades evaluadas`);
                console.log(`   - No hay evaluaciones de competencias`);
                console.log(`   - Problema en la relación task_submission -> task -> subjectAssignment`);
            }
        } else {
            console.log('❌ NO SE ENCONTRÓ LENGUA CASTELLANA LITERATURA');
            console.log('\nAsignaturas encontradas:');
            if (gradesData.subjectGrades) {
                gradesData.subjectGrades.forEach(s => {
                    console.log(`   - ${s.subjectName} (${s.subjectCode})`);
                });
            }
        }

        // 7. Contar calificaciones de Lengua Castellana Literatura en recientes
        const lenguaRecentGrades = gradesData.recentGrades ? gradesData.recentGrades.filter(grade =>
            grade.subject && (
                grade.subject.name.toLowerCase().includes('lengua') || 
                grade.subject.name.toLowerCase().includes('castellana') ||
                grade.subject.name.toLowerCase().includes('literatura')
            )
        ) : [];
        
        console.log(`\n7. CALIFICACIONES RECIENTES DE LENGUA: ${lenguaRecentGrades.length}`);
        if (lenguaRecentGrades.length > 0) {
            lenguaRecentGrades.forEach((grade, index) => {
                console.log(`   ${index + 1}. ${grade.title}: ${grade.grade}/${grade.maxGrade} (${grade.type})`);
            });
        }

        console.log('\n\n=== FIN DEBUG PABLO GONZÁLEZ RUIZ ===');

    } catch (error) {
        console.error('❌ ERROR en debug:', error.message);
        if (error.response) {
            console.error('   Status:', error.response.status);
            console.error('   Data:', JSON.stringify(error.response.data, null, 2));
        }
    }
}

// Ejecutar debug
debugPabloGrades();