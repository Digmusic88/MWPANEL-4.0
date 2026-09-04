import React from 'react';
import { Button, Card, Tag, Typography } from 'antd';
import {
  ApartmentOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import './AcademicCreationGuide.css';

const { Paragraph, Text, Title } = Typography;

interface Props {
  academicYearName?: string;
  assignmentCount: number;
  groupCount: number;
  sessionCount: number;
  unscheduledGroupCount: number;
  canCreate: boolean;
  onOpenSchedule: () => void;
  onCreateAssignment: () => void;
  onCreateGroup: () => void;
  onCreateSession: () => void;
}

interface ManualStep {
  number: number;
  title: string;
  icon: React.ReactNode;
  why: string;
  represents: string;
  complete: string;
  enables: string;
  prerequisite: string;
  buttonLabel: string;
  onClick: () => void;
}

const AcademicCreationGuide: React.FC<Props> = ({
  academicYearName,
  assignmentCount,
  groupCount,
  sessionCount,
  unscheduledGroupCount,
  canCreate,
  onOpenSchedule,
  onCreateAssignment,
  onCreateGroup,
  onCreateSession,
}) => {
  const completedStage = sessionCount
    ? 3
    : groupCount
      ? 2
      : assignmentCount
        ? 1
        : 0;
  const progress =
    assignmentCount === 0
      ? {
          title: 'El curso todavía no tiene una clase configurada',
          description:
            'La forma más sencilla de empezar es elegir directamente el día y la hora en el horario semanal.',
          action: 'Empezar desde el horario',
          onClick: onOpenSchedule,
        }
      : groupCount === 0
        ? {
            title: 'Las autorizaciones ya están creadas; faltan los grupos',
            description:
              'Continúa creando la clase real que usará cada profesor para organizar alumnado y horario.',
            action: 'Continuar con un grupo docente',
            onClick: onCreateGroup,
          }
        : unscheduledGroupCount > 0
          ? {
              title: `${unscheduledGroupCount} ${unscheduledGroupCount === 1 ? 'grupo todavía no aparece' : 'grupos todavía no aparecen'} en el horario`,
              description:
                'Coloca su primera sesión indicando día, horas y aula. Después podrás añadir las demás.',
              action: 'Colocar la primera sesión',
              onClick: onCreateSession,
            }
          : {
              title: 'La estructura académica ya está en marcha',
              description:
                'Puedes revisar el horario, crear nuevas clases completas o continuar añadiendo sesiones.',
              action: 'Abrir horario semanal',
              onClick: onOpenSchedule,
            };

  const steps: ManualStep[] = [
    {
      number: 1,
      title: 'Asignación docente',
      icon: <SafetyCertificateOutlined aria-hidden />,
      why: 'Se llama así porque asigna una materia concreta a un profesor dentro de este curso académico.',
      represents:
        'Es la autorización de trabajo: une profesor, asignatura y curso, grupos de referencia, vigencia y permisos.',
      complete:
        'Elige la asignatura, el profesor, los grupos base de referencia, la vigencia y qué podrá gestionar.',
      enables:
        'Permite crear uno o varios grupos docentes para esa asignatura.',
      prerequisite: 'Solo necesita que el curso académico esté seleccionado.',
      buttonLabel: 'Crear asignación docente',
      onClick: onCreateAssignment,
    },
    {
      number: 2,
      title: 'Grupo docente',
      icon: <ApartmentOutlined aria-hidden />,
      why: 'Se llama grupo docente porque es la clase real con la que trabajará el profesor, no otra copia de la asignatura.',
      represents:
        'Crea el espacio donde se incorporará al alumnado y se relacionarán asistencia, tareas, calificaciones y recursos.',
      complete:
        'Selecciona la asignación autorizante, confirma el nombre, los grupos de procedencia y sus fechas.',
      enables:
        'Permite incorporar alumnado activo desde la bolsa general del centro y colocar el grupo en el horario.',
      prerequisite: 'Necesita una asignación docente que permita crear grupos.',
      buttonLabel: 'Crear grupo docente',
      onClick: onCreateGroup,
    },
    {
      number: 3,
      title: 'Sesión',
      icon: <ClockCircleOutlined aria-hidden />,
      why: 'Se llama sesión porque representa cuándo y dónde sucede una clase concreta o una serie recurrente de clases.',
      represents:
        'Coloca el grupo docente en un día, una hora y un aula del horario.',
      complete:
        'Selecciona el grupo, día, inicio, fin, aula, recurrencia y vigencia.',
      enables:
        'Hace que la clase aparezca en los horarios del profesor y del alumnado incorporado.',
      prerequisite: 'Necesita que el grupo docente ya exista.',
      buttonLabel: 'Crear sesión',
      onClick: onCreateSession,
    },
  ];

  return (
    <section
      className='academic-creation-guide'
      aria-labelledby='academic-creation-guide-title'
    >
      <Card>
        <div className='academic-creation-guide__heading'>
          <div>
            <Title id='academic-creation-guide-title' level={3}>
              Pasarela de creación académica
            </Title>
            <Paragraph>
              Sigue una ruta guiada para que profesor, grupo y horario queden
              conectados desde el principio.
            </Paragraph>
          </div>
          <Tag color='blue'>Curso {academicYearName || 'sin seleccionar'}</Tag>
        </div>

        <div
          className='academic-creation-guide__status'
          role='status'
          aria-live='polite'
        >
          <div>
            <Text strong>{progress.title}</Text>
            <Paragraph>{progress.description}</Paragraph>
            <div
              className='academic-creation-guide__counts'
              aria-label='Progreso del curso seleccionado'
            >
              <span>{assignmentCount} asignaciones</span>
              <span>{groupCount} grupos</span>
              <span>{sessionCount} sesiones</span>
            </div>
          </div>
          <Button
            type='primary'
            onClick={progress.onClick}
            disabled={!canCreate}
          >
            {progress.action}
          </Button>
        </div>

        <div className='academic-creation-guide__recommended'>
          <div className='academic-creation-guide__recommended-icon'>
            <CalendarOutlined aria-hidden />
          </div>
          <div>
            <Tag color='green'>Ruta recomendada</Tag>
            <Title level={4}>Crear una clase completa desde el horario</Title>
            <Paragraph>
              Abre el horario semanal y pulsa el botón <PlusOutlined /> en el
              día y la hora elegidos. Un único formulario reúne la{' '}
              <Text strong>Asignación docente</Text>, el{' '}
              <Text strong>Grupo docente</Text> y la primera{' '}
              <Text strong>Sesión</Text>.
            </Paragraph>
            <Paragraph className='academic-creation-guide__atomic-note'>
              <CheckCircleOutlined aria-hidden /> Todo se confirma junto: si una
              parte no es válida, no se guarda una clase incompleta. Si el grupo
              ya existe, el mismo formulario permite añadir solo la sesión.
            </Paragraph>
          </div>
          <Button
            type='primary'
            icon={<CalendarOutlined />}
            onClick={onOpenSchedule}
            disabled={!canCreate}
          >
            Abrir horario semanal
          </Button>
        </div>

        <div className='academic-creation-guide__manual-heading'>
          <Title level={4}>Ruta avanzada o manual</Title>
          <Paragraph>
            Úsala cuando necesites preparar cada elemento por separado. El orden
            correcto es 1 → 2 → 3. Los botones siguen disponibles y, si falta un
            requisito previo, el formulario te indicará cómo completarlo.
          </Paragraph>
          <Paragraph type='secondary'>
            El “motivo administrativo” viene ya rellenado en las altas
            ordinarias. Sirve para dejar trazabilidad de quién hizo el cambio y
            por qué; no significa que estés solicitando una excepción.
          </Paragraph>
        </div>

        <ol className='academic-creation-guide__steps'>
          {steps.map(step => {
            const done = completedStage >= step.number;
            const current = completedStage + 1 === step.number;
            return (
              <li
                key={step.number}
                className='academic-creation-guide__step'
                data-status={done ? 'done' : current ? 'current' : 'pending'}
                aria-current={current ? 'step' : undefined}
              >
                <div className='academic-creation-guide__step-title'>
                  <span className='academic-creation-guide__step-number'>
                    {done ? <CheckCircleOutlined aria-hidden /> : step.number}
                  </span>
                  <span className='academic-creation-guide__step-icon'>
                    {step.icon}
                  </span>
                  <Title level={5}>{step.title}</Title>
                </div>
                <dl>
                  <div>
                    <dt>Por qué se llama así</dt>
                    <dd>{step.why}</dd>
                  </div>
                  <div>
                    <dt>Qué representa</dt>
                    <dd>{step.represents}</dd>
                  </div>
                  <div>
                    <dt>Qué debes completar</dt>
                    <dd>{step.complete}</dd>
                  </div>
                  <div>
                    <dt>Qué habilita</dt>
                    <dd>{step.enables}</dd>
                  </div>
                  <div>
                    <dt>Requisito previo</dt>
                    <dd>{step.prerequisite}</dd>
                  </div>
                </dl>
                <Button
                  icon={<PlusOutlined />}
                  onClick={step.onClick}
                  disabled={!canCreate}
                >
                  {step.buttonLabel}
                </Button>
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
};

export default AcademicCreationGuide;
