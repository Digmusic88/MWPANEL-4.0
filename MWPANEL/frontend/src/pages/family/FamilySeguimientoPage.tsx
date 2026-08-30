import React, { Suspense } from 'react'
import { Tabs, Spin } from 'antd'
import { Page, PageHeader } from '@/components/ui'
import { GradingPageHelp } from '@/components/grading/GradingPageHelp'

const FamilyTasksPage = React.lazy(() => import('./TasksPage'))
const ActivitiesPage = React.lazy(() => import('./ActivitiesPage'))
const FamilySubjectTasksPage = React.lazy(() => import('./FamilySubjectTasksPage'))

const fallback = (
  <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
    <Spin />
  </div>
)

/**
 * Página unificada de seguimiento académico para familias. Reúne en pestañas las tres
 * secciones que antes eran ítems de menú separados y confundían a las familias
 * (deberes / actividades de clase / semáforo diario). Cada pestaña se explica con el mismo
 * patrón de ayuda que el cuaderno del docente (GradingPageHelp).
 */
const FamilySeguimientoPage: React.FC = () => (
  <Page>
    <PageHeader
      title="Seguimiento académico"
      subtitle="Deberes, actividades de clase y seguimiento diario de tus hijos"
    />
    <Tabs
      defaultActiveKey="deberes"
      items={[
        {
          key: 'deberes',
          label: 'Tareas y deberes',
          children: (
            <>
              <GradingPageHelp
                title="¿Qué es «Tareas y deberes»?"
                whatIs="Los deberes y tareas que los profesores mandan para casa, con su fecha de entrega y, cuando se corrigen, su nota. Aquí también aparecen los «Test Yourself»."
                steps={[
                  'Elige el hijo/a (si tienes más de uno).',
                  'Revisa las tareas pendientes, entregadas y calificadas de cada asignatura.',
                  'Los «Test Yourself» (etiqueta morada) son exámenes que se hacen en clase: no requieren entrega digital.',
                ]}
                purpose="Para acompañar a tu hijo/a con sus deberes y ver cómo van sus entregas y calificaciones."
              />
              <Suspense fallback={fallback}>
                <FamilyTasksPage embedded />
              </Suspense>
            </>
          ),
        },
        {
          key: 'actividades',
          label: 'Actividades de clase',
          children: (
            <>
              <GradingPageHelp
                title="¿Qué es «Actividades de clase»?"
                whatIs="Las valoraciones del trabajo del día a día en clase (una carita o una nota, a veces con una rúbrica de detalle). No son deberes de casa, sino el seguimiento del trabajo en el aula."
                steps={[
                  'Elige el hijo/a.',
                  'Verás cada actividad valorada con su fecha y asignatura.',
                  'Pulsa una actividad con rúbrica para ver el detalle por criterios.',
                ]}
                purpose="Para saber cómo trabaja tu hijo/a en clase día a día, más allá de los exámenes y los deberes."
              />
              <Suspense fallback={fallback}>
                <ActivitiesPage embedded />
              </Suspense>
            </>
          ),
        },
        {
          key: 'semaforo',
          label: 'Seguimiento diario',
          children: (
            <>
              <GradingPageHelp
                title="¿Qué es el «Seguimiento diario»?"
                whatIs="Un semáforo que el profesor marca cada día, por asignatura, indicando si tu hijo/a hizo su tarea o trabajo de ese día."
                steps={[
                  'Elige el hijo/a.',
                  'Entra en una asignatura para ver su histórico día a día.',
                ]}
                purpose="Para ver de un vistazo la constancia diaria de tu hijo/a en cada asignatura."
                levels={[
                  { label: 'Verde', color: 'green', meaning: 'Bien — hizo su tarea o trabajo del día.' },
                  { label: 'Naranja', color: 'orange', meaning: 'A medias — lo hizo de forma parcial.' },
                  { label: 'Rojo', color: 'red', meaning: 'Sin realizar — no lo hizo.' },
                ]}
              />
              <Suspense fallback={fallback}>
                <FamilySubjectTasksPage embedded />
              </Suspense>
            </>
          ),
        },
      ]}
    />
  </Page>
)

export default FamilySeguimientoPage
