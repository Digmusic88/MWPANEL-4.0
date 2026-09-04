# Trabajos multi-asignatura — Diseño

> Continuación del roadmap del Cuaderno del Profesor. Petición del usuario
> (2026-07-08): hoy la pestaña "Trabajos" del Cuaderno solo muestra tareas
> cuando hay una asignatura seleccionada en la pestaña "Notas" — si no la
> hay, sale vacía. Se pide que muestre todas las tareas de todas las
> asignaturas del profesor por defecto, con una etiqueta de asignatura por
> fila y un filtro por asignatura en la cabecera.

## Estado actual (investigado)

- `GET /tasks/teacher/my-tasks` (`TasksService.findAllByTeacher`) ya trata
  `subjectAssignmentId` como **opcional** (`TaskQueryDto.subjectAssignmentId?:
  string`, `@IsOptional()`) — si se omite, devuelve TODAS las tareas activas
  del profesor. El `queryBuilder` ya hace `leftJoinAndSelect('task.subjectAssignment', ...)`
  + `.subject` + `.classGroup`, así que cada tarea ya trae su asignatura
  completa en la respuesta aunque hoy el frontend no la lea. **No se
  necesita ningún cambio de backend.**
- `TrabajosTab.tsx` hoy exige `subjectAssignmentId: string` (prop
  obligatoria), lo usa como query param del fetch, y lo reenvía tal cual a
  `CreateWorkModal` (`defaultSubjectAssignmentId`) y a `SaberTaggingPanel`
  (`subjectAssignmentId`) en cada fila — asumiendo que TODAS las filas
  pertenecen a la misma asignatura.
- `TeacherGradebookPage.tsx` monta `TrabajosTab` condicionalmente:
  `children: selectedId ? <TrabajosTab subjectAssignmentId={selectedId} /> : null`.
  El `<Tabs>` tiene `destroyInactiveTabPane`, así que cada vez que el
  profesor entra en la pestaña Trabajos, el componente se **re-crea desde
  cero** — cualquier prop que reciba refleja el estado de Notas en ESE
  momento, no hace falta reaccionar a cambios mientras está montado.
- `/activities/teacher/subject-assignments` (ya usado por `CreateWorkModal`)
  devuelve `{id, subject:{id,name,code}, classGroup:{id,name}}[]` — la
  lista completa de asignaturas del profesor, independiente de si tienen
  tareas o no. `SubjectAssignmentLite` ya está definido y exportado desde
  `CreateWorkModal.tsx`.

## Decisiones (confirmadas con el usuario)

1. **Comportamiento híbrido**: si Notas tiene una asignatura seleccionada,
   Trabajos arranca acotado a esa (como hoy); si no, arranca mostrando
   todas. El nuevo filtro de cabecera permite cambiar la vista después, en
   cualquiera de los dos casos.
2. Arquitectura de datos: **un único fetch, siempre sin `subjectAssignmentId`**
   (todas las tareas del profesor, tope 1000 como hoy), con el filtrado por
   asignatura aplicado en cliente — mismo patrón que el buscador por título
   ya existente. El comportamiento híbrido del punto 1 se resuelve dando al
   filtro un **valor inicial** (la asignatura de Notas si la hay, si no
   "Todas"), no con una consulta distinta al backend.
3. "Nueva tarea" precarga la asignatura del filtro activo si no es "Todas";
   si es "Todas", el modal se abre sin preselección (el profesor la elige
   con el selector que `CreateWorkModal` ya tiene).

## Cambios

### `TrabajosTab.tsx`

- `TrabajosTabProps`: `subjectAssignmentId: string` (obligatoria) →
  `initialSubjectAssignmentId?: string` (opcional, solo fija el valor
  inicial del filtro).
- `TaskRow`: se añade el campo que el backend ya devuelve:
  ```typescript
  subjectAssignment: {
    id: string;
    subject: { id: string; name: string; code: string };
    classGroup: { id: string; name: string };
  };
  ```
- Nuevo estado `subjectFilter: string | undefined`, inicializado a
  `initialSubjectAssignmentId` (`undefined` = "Todas").
- Nuevo estado `assignments: SubjectAssignmentLite[]` (importado de
  `CreateWorkModal.tsx`, donde ya se exporta), poblado en el montaje con
  `GET /activities/teacher/subject-assignments`.
- `fetchAll()`: la URL pasa a ser `/tasks/teacher/my-tasks?limit=1000`
  (sin `subjectAssignmentId`) — se ejecuta una sola vez al montar
  (`useEffect(() => { fetchAll(); }, [])`, ya no depende de ningún prop).
- `filtered`: se añade el filtro por asignatura, combinado con el de
  texto ya existente:
  ```typescript
  const filtered = items.filter((it) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || (it.title || '').toLowerCase().includes(q);
    const matchesSubject = !subjectFilter || it.subjectAssignment?.id === subjectFilter;
    return matchesSearch && matchesSubject;
  });
  ```
- Nueva columna "Asignatura", insertada justo después de "Título" y antes
  de "Fecha de entrega" (orden final: Título, Asignatura, Fecha de entrega,
  Estado, Entregas, Acciones), con un `<Tag>` igual de estilo que el de
  Estado:
  ```tsx
  {
    title: 'Asignatura', key: 'subject', width: 160,
    render: (_: unknown, r: TaskRow) => (
      <Tag>{r.subjectAssignment?.subject?.name} · {r.subjectAssignment?.classGroup?.name}</Tag>
    ),
  },
  ```
- Nuevo `<Select>` en la cabecera, junto al `Input.Search`:
  ```tsx
  <Select
    value={subjectFilter}
    onChange={setSubjectFilter}
    allowClear
    placeholder="Todas las asignaturas"
    style={{ width: 220 }}
    options={assignments.map((a) => ({ value: a.id, label: `${a.subject.name} · ${a.classGroup.name}` }))}
  />
  ```
  (`allowClear` en vez de una opción "Todas" explícita: al limpiar,
  `subjectFilter` vuelve a `undefined` — mismo efecto, menos código.)
- Botones de fila que hoy usan el `subjectAssignmentId` de la pestaña
  (`SaberTaggingPanel` en el Modal de Saberes) pasan a usar el de la
  propia fila: `subjectAssignmentId={saberTask.subjectAssignment.id}`.
- `CreateWorkModal`: `defaultSubjectAssignmentId={subjectFilter}` (en vez
  del prop de la pestaña que ya no existe).
- Copy actualizado: banner ("...de tus asignaturas" en vez de "de esta
  asignatura"), texto vacío de la tabla ("No hay tareas que coincidan con
  el filtro" en vez de "...en esta asignatura").

### `TeacherGradebookPage.tsx`

- Se elimina el montaje condicional:
  ```tsx
  { key: 'trabajos', label: <span><FileTextOutlined /> Trabajos</span>, children: <TrabajosTab initialSubjectAssignmentId={selectedId} /> },
  ```
  (`TrabajosTab` se monta siempre; `destroyInactiveTabPane` ya garantiza
  que se recrea con el `selectedId` correcto cada vez que se entra en la
  pestaña.)

## Manejo de errores

- Fallo al cargar `/activities/teacher/subject-assignments` (lista para el
  filtro): se degrada a un desplegable vacío (solo "Todas" disponible) sin
  bloquear el resto de la pestaña — mismo patrón defensivo que otros
  fetches de este fichero (`catch(() => setAssignments([]))`).
- El resto del manejo de errores (fetch de tareas, publicar/cerrar/borrar)
  no cambia.

## Testing

- `TrabajosTab.test.tsx`: los tests existentes que hoy pasan
  `subjectAssignmentId="sa-1"` pasan a usar `initialSubjectAssignmentId`
  (o se omite, para el caso "sin selección"); se añaden:
  - fetch sin `subjectAssignmentId` en la URL cuando no hay valor inicial.
  - con dos tareas de asignaturas distintas en el mock, el filtro de
    cabecera reduce la tabla a una sola.
  - la columna "Asignatura" muestra el tag correcto por fila.
  - "Nueva tarea" recibe `defaultSubjectAssignmentId` igual al filtro
    activo (y `undefined` cuando el filtro está en "Todas").
- `TeacherGradebookPage`'s test (si existe y asume el montaje condicional
  de Trabajos) se actualiza para reflejar que ahora se monta siempre.

## Fuera de alcance

- Evaluación automática de saberes a partir de la puntuación obtenida
  (pedida en la misma conversación, pero como pieza separada e
  independiente) — requiere su propio brainstorming, no se aborda aquí.
- No se cambia el backend en absoluto.
- No se toca `ActivitiesPage.tsx` (ese fichero ya tiene su propio filtro
  por vista Lista/Asignaturas y no depende de la selección de Notas).
