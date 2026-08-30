import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

// Plantillas reutilizables de eventos de calendario, gestionadas desde
// AdminCalendarPage.tsx (sección "Plantillas de Eventos"). Tabla propia
// (no reutiliza calendar_events) porque una plantilla no es un evento real:
// no tiene fechas ni asignaciones a grupos/asignaturas/alumnos, solo valores
// por defecto que rellenan el formulario de creación de eventos.
@Entity('calendar_event_templates')
export class CalendarEventTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, nullable: false })
  name: string;

  // Se guarda como varchar (no enum de CalendarEventType) porque las opciones
  // del formulario de plantillas en el frontend son un subconjunto distinto
  // (meeting/evaluation/activity/holiday/excursion/festival) y no deben
  // acoplarse al enum de eventos reales.
  @Column({ type: 'varchar', length: 50, nullable: false })
  type: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  // Horas, tal como lo etiqueta el formulario ("Duración por Defecto (horas)").
  @Column({ type: 'integer', nullable: false, default: 1 })
  defaultDuration: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  recurrencePattern: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdBy: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
