# Feature: sección dedicada "Preinscripciones" en el panel de Secretaría

Repo `/opt/mw-secretaria` (NestJS backend `backend/`, prefix `/api`; frontend Vite+React+antd
`frontend/`, TODO en un único `src/App.tsx` de ~6400 líneas más `src/components/InscripcionDrawer.tsx`).
PRODUCCIÓN — build cuidadoso, NO desplegar (rebuild de imagen/deploy lo hace el controlador tras
revisar). NO git commit/stash/add (no hay repo git aquí en este árbol de trabajo para este cambio,
trátalo como el resto del código: solo edita ficheros).

## Motivo
Hoy, cuando llega una preinscripción (vía el nuevo formulario web público o el flujo de papel), se
guarda como `secretaria.enrollments.status='preinscrito'` y solo es visible si el personal filtra
manualmente la vista genérica "Matrículas" por ese estado. El cliente pide una **sección dedicada y
visible** para que el personal se dé cuenta de un vistazo de que hay preinscripciones nuevas
pendientes de revisar/confirmar/admitir, con la información necesaria para poder contactar a la
familia.

## Backend — enriquecer `GET /secretaria/enrollments` (`backend/src/modules/enrollments/enrollments.controller.ts`, método `list`)

El `SELECT` actual (dentro de `list()`) ya filtra por `status` vía query param y devuelve
`studentName`/`serviceName`/`groupName`/`studentId`/etc. Añade a ese mismo `SELECT` (sin romper los
campos existentes, que otros usos de la vista "Matrículas" ya consumen):
- `e.notes AS "notes"` — el texto de las respuestas del programa (ya se compone en el intake:
  MCER/colegio/academia previa para inglés, estilos para danza, etc.) — el personal necesita verlo
  de un vistazo.
- `e.created_at AS "enrolledAt"` — para poder ordenar por más reciente primero.
- Contacto del tutor principal: añade un `LEFT JOIN LATERAL` (o subconsulta) a
  `secretaria.guardians g2` sobre `g2.family_id = st.family_id AND g2.is_primary_contact = true`
  (fallback al primero si no hay ninguno marcado primario) para traer
  `g2.full_name AS "contactoNombre"`, `g2.phone AS "contactoTelefono"`, `g2.email AS "contactoEmail"`.

No cambies la forma de los parámetros de query existentes (`academicYearId`/`serviceId`/`status`)
ni el orden por defecto salvo que decidas añadir un `ORDER BY e.created_at DESC` SOLO cuando se
filtra explícitamente por `status='preinscrito'` desde el frontend (puedes mantener el
`ORDER BY "studentName"` general y dejar que el frontend ordene client-side por `enrolledAt` si es
más simple — tu criterio, pero no rompas el orden que ya esperan otras vistas que llaman a este
mismo endpoint sin filtro de estado).

## Frontend — nueva sección de menú "Preinscripciones"

En `frontend/src/App.tsx`, dentro de la función `App()`:
1. Añade una entrada al objeto `LABELS`: `preinscripciones: { icon: <UserAddOutlined />, label: 'Preinscripciones' }`.
2. Añádela al grupo `GROUPS` con key `'g_alumnado'` (Alumnado), como PRIMER hijo de ese grupo (antes
   de `'alumnos'`), para que sea lo primero que vea el personal al abrir "Alumnado":
   `{ key: 'g_alumnado', ..., children: ['preinscripciones', 'alumnos', 'matriculas', 'familias', 'bajas', 'nivel', 'documentacion'] }`.
3. **Badge de recuento**: el item de menú "Preinscripciones" debe mostrar un contador (número de
   `enrollments` con `status='preinscrito'`) junto a la etiqueta — usa el componente `Badge` de antd
   (`import { Badge } from 'antd'` si no está ya importado) envolviendo el label en el array `items`
   que se pasa al `<Menu>` (busca dónde se construye `groupItems`/`items` — es el array que arma
   `LABELS[k].icon`/`LABELS[k].label` en un `.map`; para el key `'preinscripciones'` específicamente,
   sustituye el label plano por `<span>Preinscripciones <Badge count={preinscripcionesCount} style={{marginLeft:6}} /></span>`).
   Obtén `preinscripcionesCount` con una llamada ligera al montar el componente (p.ej.
   `api.get('/enrollments?status=preinscrito').then(r => setPreinscripcionesCount(r.data.length))`
   con `useEffect(...,[])`) — no hace falta polling en tiempo real, basta con refrescar al montar
   la app y tras volver de la vista de preinscripciones (puedes recargar el conteo cuando `view`
   cambie a `'preinscripciones'` y también cuando se salga de ella, para que se actualice tras
   confirmar alguna).

4. **Nuevo componente `PreinscripcionesView`** (dentro del mismo `App.tsx`, siguiendo el patrón de
   los demás componentes de vista del fichero — búscalos por nombre, p.ej. el que renderiza
   `view==='matriculas'`, para replicar el estilo/estructura: uso de `Table` de antd, `Card`,
   manejo de loading, etc.):
   - Llama a `GET /secretaria/enrollments?status=preinscrito` (usa el `academicYearId` activo si
     el patrón existente en el fichero lo requiere — mira cómo lo hacen otras vistas para obtener
     el año activo, probablemente vía un contexto/prop ya disponible en `App`/`Dashboard`).
   - **Agrupa las filas por alumno** (`studentId`): un alumno puede tener varias preinscripciones
     (una por programa). Muestra una fila por alumno con:
     - Nombre del alumno (`studentName`).
     - Programa(s) pendientes como `Tag`s (uno por `serviceName` de sus enrollments en 'preinscrito').
     - Contacto: `contactoNombre` + `contactoTelefono` + `contactoEmail` (si vienen).
     - Fecha de solicitud (`enrolledAt`, formateada, la más reciente de sus enrollments si tiene
       varias).
     - Notas (tooltip o columna expandible con `notes` de cada programa — puede ser largo, usa un
       `Tooltip`/`Popover` o una fila expandible de `Table` para no saturar la tabla).
   - Ordena por fecha de solicitud, más reciente primero.
   - Cada fila tiene un botón **"Revisar"** que abre el `InscripcionDrawer` YA EXISTENTE
     (`<InscripcionDrawer open={...} editingStudentId={studentId} onClose={...} onSaved={...} />`
     — reutilízalo tal cual, es el mismo componente que ya permite ver/editar todos los datos del
     alumno/familia y cambiar el `status` de sus matrículas, incluida la transición a
     `'matriculado'`). Al cerrar el drawer tras guardar (`onSaved`), refresca la tabla de
     preinscripciones (y el contador del badge).
   - Un estado vacío claro ("No hay preinscripciones pendientes") cuando la lista esté vacía.
   - Estilo consistente con el resto del panel (mismo `Card`/`Table`/tipografía que las demás
     vistas — no inventes un lenguaje visual distinto).

5. Añade el `case`/rama de render para `view === 'preinscripciones'` → `<PreinscripcionesView academicYearId={...} onCountChange={setPreinscripcionesCount} />` (o el patrón que uses para pasar el conteo hacia arriba) junto al resto de ramas de render existentes (busca dónde se renderiza `matriculas`/`alumnos` para seguir el mismo patrón exacto).

## Constraints
- NO toques el `STATUS_META`/flujo de estados existente, ni la vista "Matrículas" actual (el
  filtro por `status=preinscrito` que ya tenía sigue funcionando igual — esta es una sección
  NUEVA y ADICIONAL, no un reemplazo).
- Reutiliza `InscripcionDrawer` tal cual — NO dupliques su lógica de edición.
- Verifica que el backend compila: `cd backend && npm run build` (limpio, sin errores).
- Verifica que el frontend compila: `cd frontend && npm run build` (limpio, sin errores de tipos).
- NO despliegues (ni `docker build`, ni reinicies contenedores) — el controlador lo hace tras
  revisar.

## Reporta en `/opt/mw-secretaria/scratchpad-preinscripciones-view-report.md`
Ficheros tocados, el SQL exacto añadido al endpoint, dónde quedó el nuevo item de menú y el
componente `PreinscripcionesView` (con número de línea aproximado en `App.tsx`), cómo se refresca
el badge, y el resultado de ambos `npm run build`. Devuelve un status de 2 líneas + esa ruta.
