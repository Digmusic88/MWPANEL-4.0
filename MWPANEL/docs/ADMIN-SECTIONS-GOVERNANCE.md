# Gobierno funcional del administrador de MW Panel

Actualizado: 2026-07-31.

## Frontera entre plataformas

- **Secretaría** es la fuente operativa para preinscripciones, matrículas,
  documentación, bajas, cobros, remesas y organización de servicios.
- **MW Panel** conserva identidad y acceso, estructura académica, docencia,
  evaluación, asistencia escolar, expediente, comunicaciones y recursos.
- El endpoint `POST /api/enrollment` de MW Panel permanece activo como contrato
  técnico de aprovisionamiento para Secretaría. No implica que deba existir una
  pantalla de inscripción en el administrador.

## Secciones retiradas de navegación

Las siguientes páginas quedan fuera de las rutas y del menú administrativo, sin
borrar sus datos ni servicios backend:

- Inscripción.
- Horarios, horarios por grupo y constructor de horarios.
- Reconocimiento facial.
- DUA y adaptaciones curriculares.
- Campos personalizados y subgrupos por necesidad.

Para reactivar una sección debe existir una persona responsable, datos reales,
un flujo operativo aprobado y una configuración de permisos coherente.

## Estadísticas del centro

La ruta `/admin/center-statistics` ofrece únicamente agregados sin datos
personales: comunidad educativa, asistencia del curso vigente, evaluación,
distribución por etapa y grupo, recursos, publicaciones, próximos eventos,
reuniones y tareas de claustro abiertas.

## Regla de mantenimiento

Una sección administrativa debe poder asociarse a un módulo, rol y responsable.
Las secciones desactivadas no deben quedar accesibles mediante URL directa. La
retirada de interfaz no autoriza borrar tablas o endpoints que formen parte del
contrato Secretaría–MW Panel.
