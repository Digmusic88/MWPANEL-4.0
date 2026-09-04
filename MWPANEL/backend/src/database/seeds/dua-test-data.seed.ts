/**
 * @seed: DUA Test Data
 * @module: DUA (Diseño Universal para el Aprendizaje)
 * @description: Datos de prueba para el sistema DUA
 * @usage: npm run seed:dua
 */

import { DataSource } from 'typeorm';
import { DuaProfile } from '../../modules/dua/entities/dua-profile.entity';
import { DuaAccommodation, AccommodationStatus, AccommodationType } from '../../modules/dua/entities/dua-accommodation.entity';
import { AccommodationEffectiveness } from '../../modules/dua/entities/accommodation-effectiveness.entity';
import { Student } from '../../modules/students/entities/student.entity';
import { User } from '../../modules/users/entities/user.entity';
import { UserProfile } from '../../modules/users/entities/user-profile.entity';

export async function seedDuaTestData(dataSource: DataSource): Promise<void> {
  console.log('🌱 Iniciando siembra de datos DUA...');

  const duaProfileRepository = dataSource.getRepository(DuaProfile);
  const duaAccommodationRepository = dataSource.getRepository(DuaAccommodation);
  const effectivenessRepository = dataSource.getRepository(AccommodationEffectiveness);
  const studentRepository = dataSource.getRepository(Student);
  const userRepository = dataSource.getRepository(User);

  try {
    // Buscar estudiantes existentes
    const students = await studentRepository.find({
      relations: ['user', 'user.profile'],
      take: 5,
    });

    if (students.length === 0) {
      console.log('❌ No se encontraron estudiantes. Ejecutar seeds básicos primero.');
      return;
    }

    // Buscar profesores para asignar como evaluadores
    const teachers = await userRepository.find({
      where: { role: 'teacher' as any },
      take: 3,
    });

    if (teachers.length === 0) {
      console.log('❌ No se encontraron profesores. Ejecutar seeds básicos primero.');
      return;
    }

    // 1. Crear perfiles DUA para estudiantes
    console.log('📋 Creando perfiles DUA...');
    
    const duaProfilesData = [
      {
        student: students[0],
        evaluator: teachers[0],
        learningStyles: {
          visual: 'high',
          auditory: 'medium',
          kinesthetic: 'low',
          readingWriting: 'medium',
        },
        multipleIntelligences: {
          linguistic: 'high',
          logicalMathematical: 'medium',
          spatial: 'high',
          bodilyKinesthetic: 'low',
          musical: 'medium',
          interpersonal: 'high',
          intrapersonal: 'medium',
          naturalistic: 'low',
        },
        barriersIdentified: [
          'Dificultad para concentrarse en entornos ruidosos',
          'Necesita tiempo adicional para procesar información auditiva',
          'Dificultad con tareas que requieren coordinación motora fina',
        ],
        strengths: [
          'Excelente comprensión visual',
          'Buenas habilidades de comunicación',
          'Capacidad de trabajo en equipo',
          'Creatividad en resolución de problemas',
        ],
        challenges: [
          'Distracción en ambientes con mucho ruido',
          'Dificultad para seguir instrucciones orales largas',
          'Necesita refuerzo visual para conceptos abstractos',
        ],
        goals: [
          'Mejorar la concentración en entornos diversos',
          'Desarrollar estrategias de procesamiento auditivo',
          'Fortalecer habilidades de organización personal',
        ],
        recommendedAccommodations: [
          'Ubicación preferencial en el aula',
          'Instrucciones escritas además de orales',
          'Tiempo adicional para tareas complejas',
          'Uso de organizadores gráficos',
        ],
        notes: 'Estudiante muy motivado que responde bien al apoyo visual y estructurado.',
      },
      {
        student: students[1],
        evaluator: teachers[1],
        learningStyles: {
          visual: 'low',
          auditory: 'high',
          kinesthetic: 'high',
          readingWriting: 'medium',
        },
        multipleIntelligences: {
          linguistic: 'medium',
          logicalMathematical: 'high',
          spatial: 'low',
          bodilyKinesthetic: 'high',
          musical: 'high',
          interpersonal: 'medium',
          intrapersonal: 'high',
          naturalistic: 'medium',
        },
        barriersIdentified: [
          'Dificultad para permanecer sentado por períodos largos',
          'Necesita movimiento para procesar información',
          'Dificultad con tareas puramente visuales',
        ],
        strengths: [
          'Excelente procesamiento auditivo',
          'Habilidades matemáticas destacadas',
          'Capacidad de aprendizaje a través del movimiento',
          'Buena memoria musical',
        ],
        challenges: [
          'Necesidad de movimiento constante',
          'Dificultad con representaciones gráficas complejas',
          'Requiere descansos frecuentes',
        ],
        goals: [
          'Desarrollar estrategias de autorregulación',
          'Mejorar habilidades de representación visual',
          'Fortalecer la resistencia a tareas sedentarias',
        ],
        recommendedAccommodations: [
          'Descansos de movimiento programados',
          'Uso de material manipulativo',
          'Explicaciones orales detalladas',
          'Actividades de aprendizaje kinestésico',
        ],
        notes: 'Estudiante que aprende mejor a través del movimiento y la experiencia directa.',
      },
      {
        student: students[2],
        evaluator: teachers[0],
        learningStyles: {
          visual: 'medium',
          auditory: 'low',
          kinesthetic: 'medium',
          readingWriting: 'high',
        },
        multipleIntelligences: {
          linguistic: 'high',
          logicalMathematical: 'medium',
          spatial: 'medium',
          bodilyKinesthetic: 'low',
          musical: 'low',
          interpersonal: 'low',
          intrapersonal: 'high',
          naturalistic: 'medium',
        },
        barriersIdentified: [
          'Ansiedad en situaciones de grupo',
          'Dificultad para expresarse oralmente',
          'Sensibilidad a críticas',
        ],
        strengths: [
          'Excelentes habilidades de escritura',
          'Capacidad de trabajo independiente',
          'Pensamiento reflexivo profundo',
          'Buena organización personal',
        ],
        challenges: [
          'Participación en discusiones grupales',
          'Presentaciones orales',
          'Trabajo colaborativo',
        ],
        goals: [
          'Desarrollar confianza en la expresión oral',
          'Mejorar habilidades de trabajo en equipo',
          'Fortalecer la autoestima académica',
        ],
        recommendedAccommodations: [
          'Alternativas a presentaciones orales',
          'Tiempo adicional para reflexionar antes de responder',
          'Grupos pequeños para trabajo colaborativo',
          'Feedback escrito detallado',
        ],
        notes: 'Estudiante introspectivo con grandes fortalezas en trabajo individual.',
      },
    ];

    const createdProfiles: DuaProfile[] = [];
    
    for (const profileData of duaProfilesData) {
      // Verificar si ya existe un perfil para este estudiante
      const existingProfile = await duaProfileRepository.findOne({
        where: { student: { id: profileData.student.id } },
      });

      if (!existingProfile) {
        const profile = duaProfileRepository.create({
          student: profileData.student,
          evaluatedBy: profileData.evaluator,
          learningStyles: profileData.learningStyles,
          multipleIntelligences: profileData.multipleIntelligences,
          barriersIdentified: profileData.barriersIdentified,
          strengths: profileData.strengths,
          challenges: profileData.challenges,
          goals: profileData.goals,
          recommendedAccommodations: profileData.recommendedAccommodations,
          notes: profileData.notes,
          assessmentDate: new Date(),
          isActive: true,
        } as any);

        const savedProfile = await duaProfileRepository.save(profile);
        const duaProfile = Array.isArray(savedProfile) ? savedProfile[0] : savedProfile;
        createdProfiles.push(duaProfile);
        console.log(`✅ Perfil DUA creado para estudiante: ${profileData.student.user.profile.firstName}`);
      } else {
        createdProfiles.push(existingProfile);
        console.log(`ℹ️  Perfil DUA ya existe para estudiante: ${profileData.student.user.profile.firstName}`);
      }
    }

    // 2. Crear acomodaciones para los perfiles DUA
    console.log('🔧 Creando acomodaciones DUA...');
    
    const accommodationsData = [
      {
        profile: createdProfiles[0],
        name: 'Ubicación preferencial en el aula',
        description: 'Asiento en primera fila, alejado de distracciones visuales y auditivas',
        type: AccommodationType.SETTING,
        details: {
          setting: {
            preferentialSeating: true,
            reducedDistractors: true,
            quietEnvironment: true,
          },
        },
        justification: 'El estudiante presenta dificultades de concentración en entornos ruidosos',
        expectedOutcomes: 'Mejora en la atención sostenida y participación en clase',
        status: AccommodationStatus.APPROVED,
        isTemplate: false,
      },
      {
        profile: createdProfiles[0],
        name: 'Instrucciones escritas complementarias',
        description: 'Proporcionar instrucciones por escrito además de las explicaciones orales',
        type: AccommodationType.PRESENTATION,
        details: {
          presentation: {
            visualSupports: true,
            simplifiedText: true,
            audioSupport: false,
          },
        },
        justification: 'Necesidad de refuerzo visual para procesar información auditiva',
        expectedOutcomes: 'Mejor comprensión de tareas y reducción de errores por malentendido',
        status: AccommodationStatus.IMPLEMENTED,
        isTemplate: false,
      },
      {
        profile: createdProfiles[1],
        name: 'Descansos de movimiento programados',
        description: 'Descansos de 2-3 minutos cada 20 minutos para actividad física ligera',
        type: AccommodationType.SCHEDULING,
        details: {
          timing: {
            frequentBreaks: true,
            breakDuration: 3,
            flexibleSchedule: true,
          },
        },
        justification: 'Necesidad de movimiento para mantener la concentración',
        expectedOutcomes: 'Mejor autorregulación y mantenimiento de la atención',
        status: AccommodationStatus.IMPLEMENTED,
        isTemplate: false,
      },
      {
        profile: createdProfiles[1],
        name: 'Material manipulativo para matemáticas',
        description: 'Uso de bloques, ábacos y material concreto para conceptos abstractos',
        type: AccommodationType.PRESENTATION,
        details: {
          presentation: {
            visualSupports: true,
            simplifiedText: false,
          },
        },
        justification: 'Aprendizaje kinestésico y necesidad de experimentación directa',
        expectedOutcomes: 'Mejor comprensión de conceptos matemáticos abstractos',
        status: AccommodationStatus.APPROVED,
        isTemplate: false,
      },
      {
        profile: createdProfiles[2],
        name: 'Alternativas a presentaciones orales',
        description: 'Permitir ensayos escritos, videos o presentaciones en grupos pequeños',
        type: AccommodationType.RESPONSE,
        details: {
          response: {
            alternativeFormat: 'written',
            extraTime: true,
            timeFactor: 1.5,
          },
        },
        justification: 'Ansiedad en situaciones de exposición oral grupal',
        expectedOutcomes: 'Demostración de conocimientos sin ansiedad excesiva',
        status: AccommodationStatus.IMPLEMENTED,
        isTemplate: false,
      },
    ];

    const createdAccommodations: DuaAccommodation[] = [];
    
    for (const accommodationData of accommodationsData) {
      const accommodation = duaAccommodationRepository.create({
        name: accommodationData.name,
        description: accommodationData.description,
        type: accommodationData.type,
        details: accommodationData.details as any,
        justification: accommodationData.justification,
        expectedOutcomes: accommodationData.expectedOutcomes,
        status: accommodationData.status,
        isTemplate: accommodationData.isTemplate,
        duaProfile: accommodationData.profile,
        createdBy: teachers[0],
        requiresFamilyConsent: false,
        familyConsentReceived: false,
        startDate: new Date(),
        endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), // 90 días
      } as any);

      const savedAccommodation = await duaAccommodationRepository.save(accommodation);
      const duaAccommodation = Array.isArray(savedAccommodation) ? savedAccommodation[0] : savedAccommodation;
      createdAccommodations.push(duaAccommodation);
      console.log(`✅ Acomodación creada: ${accommodationData.name}`);
    }

    // 3. Crear evaluaciones de efectividad
    console.log('📊 Creando evaluaciones de efectividad...');
    
    const effectivenessData = [
      {
        accommodation: createdAccommodations[0],
        evaluator: teachers[0],
        rating: 4,
        observations: 'Mejora significativa en la concentración. El estudiante se distrae menos y participa más activamente.',
        improvements: [
          'Aumento del 40% en participación en clase',
          'Reducción notable de comportamientos de distracción',
          'Mejor calidad en las tareas completadas',
        ],
        challenges: [
          'Ocasionalmente se gira para hablar con compañeros',
          'Necesita recordatorios suaves para mantener la posición',
        ],
        recommendations: [
          'Continuar con la ubicación actual',
          'Considerar añadir una barrera visual lateral',
          'Evaluar nuevamente en 4 semanas',
        ],
        implementationEase: 5,
        studentAcceptance: 4,
        continuityRecommendation: 'CONTINUE',
      },
      {
        accommodation: createdAccommodations[1],
        evaluator: teachers[0],
        rating: 5,
        observations: 'Excelente respuesta a las instrucciones escritas. Ha eliminado casi por completo los errores por malentendido.',
        improvements: [
          'Reducción del 70% en errores por malentendido',
          'Mayor independencia en el trabajo',
          'Aumento en la confianza del estudiante',
        ],
        challenges: [],
        recommendations: [
          'Mantener la estrategia actual',
          'Extender a otras materias',
          'Entrenar a otros profesores en la técnica',
        ],
        implementationEase: 4,
        studentAcceptance: 5,
        continuityRecommendation: 'CONTINUE',
      },
      {
        accommodation: createdAccommodations[2],
        evaluator: teachers[1],
        rating: 3,
        observations: 'Mejora moderada en la concentración. El estudiante se adapta bien a los descansos pero necesita más estructura.',
        improvements: [
          'Mejor autorregulación durante las clases',
          'Reducción en comportamientos disruptivos',
          'Mayor participación después de los descansos',
        ],
        challenges: [
          'Dificultad para volver a la tarea después del descanso',
          'Otros estudiantes se distraen con los movimientos',
          'Necesita supervisión durante los descansos',
        ],
        recommendations: [
          'Definir actividades específicas para los descansos',
          'Crear una rutina de transición',
          'Considerar descansos fuera del aula',
        ],
        implementationEase: 3,
        studentAcceptance: 4,
        continuityRecommendation: 'MODIFY',
      },
    ];

    for (const effectivenessInfo of effectivenessData) {
      const effectiveness = effectivenessRepository.create({
        accommodation: effectivenessInfo.accommodation,
        evaluatedBy: effectivenessInfo.evaluator,
        evaluationDate: new Date(),
        effectivenessRating: effectivenessInfo.rating,
        observations: effectivenessInfo.observations,
        improvements: effectivenessInfo.improvements,
        recommendations: effectivenessInfo.recommendations,
        implementationEase: effectivenessInfo.implementationEase,
        studentAcceptance: effectivenessInfo.studentAcceptance,
        continuityRecommendation: effectivenessInfo.continuityRecommendation,
      } as any);

      await effectivenessRepository.save(effectiveness);
      console.log(`✅ Evaluación de efectividad creada para: ${effectivenessInfo.accommodation.name}`);
    }

    console.log('🎉 Siembra de datos DUA completada exitosamente!');
    console.log(`📋 ${createdProfiles.length} perfiles DUA creados`);
    console.log(`🔧 ${createdAccommodations.length} acomodaciones creadas`);
    console.log(`📊 ${effectivenessData.length} evaluaciones de efectividad creadas`);
    
  } catch (error) {
    console.error('❌ Error durante la siembra de datos DUA:', error);
    throw error;
  }
}

// Función para ejecutar el seed de forma independiente
export async function runDuaSeed() {
  console.log('🚀 Ejecutando seed DUA de forma independiente...');
  
  // Esta función debería ser llamada desde el script principal de seeds
  // o desde un comando npm específico
}
