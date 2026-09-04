# Reporte: sección "Preinscripciones" en el panel de Secretaría

## Ficheros tocados
- `backend/src/modules/enrollments/enrollments.controller.ts` — enriquecido el `SELECT` de `list()`.
- `frontend/src/App.tsx` — nuevo item de menú con badge, nueva vista `PreinscripcionesView`, wiring en `App()`.

No se ha tocado `InscripcionDrawer.tsx`, `STATUS_META`, ni la vista `Matriculas` (siguen intactos).

## Backend — SQL añadido (`enrollments.controller.ts`, método `list`)

Se añadió al mismo `SELECT` existente (sin tocar columnas/orden previos):

```sql
e.notes AS "notes", e.created_at AS "enrolledAt",
g2.full_name AS "contactoNombre", g2.phone AS "contactoTelefono", g2.email AS "contactoEmail",
...
LEFT JOIN LATERAL (
  SELECT g2.full_name, g2.phone, g2.email
  FROM secretaria.guardians g2
  WHERE g2.family_id = st.family_id
  ORDER BY g2.is_primary_contact DESC, g2.id ASC
  LIMIT 1
) g2 ON true
```

El `LEFT JOIN LATERAL` prioriza el tutor marcado `is_primary_contact=true` (`ORDER BY ... DESC`) y cae al primero disponible si no hay ninguno marcado como primario (fallback pedido en el brief). No se tocó el `ORDER BY "studentName" ASC` general ni los parámetros de query (`academicYearId`/`serviceId`/`status`) — el ordenado por fecha más reciente se hace en el frontend (client-side), tal y como el brief permitía como alternativa más simple.

## Frontend

### Menú — `LABELS` y `GROUPS` (dentro de `App()`)
- `LABELS.preinscripciones` añadido: `{ icon: <UserAddOutlined />, label: 'Preinscripciones' }` (línea ~6374, justo antes de `alumnos`).
- `GROUPS` → grupo `g_alumnado`: `children` pasó a `['preinscripciones', 'alumnos', 'matriculas', 'familias', 'bajas', 'nivel', 'documentacion']` (línea ~6402), como primer hijo tal como pedía el brief.

### Badge de recuento
- Nuevo estado `const [preinscripcionesCount, setPreinscripcionesCount] = useState(0)` (línea ~6342, junto al resto de `useState` de `App()`, **antes** de los `return` tempranos de `!ready`/`!user` para no romper las reglas de hooks).
- Nuevo `useEffect` (línea ~6353) que llama a `api.get('/enrollments', { params: { status: 'preinscrito' } })` y actualiza el contador. Dependencias: `[user, view]` → se dispara al montar (cuando `user` pasa a estar definido tras el login) y en **cada cambio de vista** (cubre "entrar y salir de Preinscripciones", incluida la actualización tras confirmar una preinscripción desde el drawer, ya que `PreinscripcionesView` también llama a `onCountChange` tras cada `load()`).
- El `.map()` que arma `children` de cada grupo de menú (línea ~6418) ahora sustituye el label plano por `<span>Preinscripciones <Badge count={preinscripcionesCount} style={{marginLeft:6}} /></span>` únicamente para `k === 'preinscripciones'`; el resto de items no se tocó.
- Se añadió `Popover` a los imports de `antd` (única dependencia nueva de import).

### Nuevo componente `PreinscripcionesView`
Ubicado en `App.tsx` líneas **1964–2078** (justo después de `Matriculas`, antes de la sección `PROGRAMAS`), siguiendo el patrón exacto de `Matriculas`/`Alumnos`:
- Carga años (`/catalog/years`) y filtra por año activo + `status=preinscrito` contra `GET /enrollments`.
- Usa `useLiveQuery(['enrollments'], load)` igual que `Matriculas`, para refresco en tiempo real.
- Agrupa las filas por `studentId` con `useMemo` (una fila por alumno, `items[]` con sus matrículas 'preinscrito'), tomando la fecha `enrolledAt` más reciente y ordenando el listado agrupado por esa fecha descendente.
- Tabla (`SearchableTable`, mismo componente que usan `Matriculas`/`Alumnos`) con columnas: Alumno, Programa(s) (Tags por `serviceName`), Contacto (`contactoNombre`/`contactoTelefono`/`contactoEmail`), Solicitud (`enrolledAt` formateada con `fmtDate`, con `sorter`), Notas (botón "Ver notas" + `Popover` con el `notes` de cada matrícula que tenga), y una columna de acción "Revisar".
- Estado vacío con `<Empty description="No hay preinscripciones pendientes" />`.
- El botón "Revisar" abre `<InscripcionDrawer open editingStudentId={studentId} onClose onSaved />` (el mismo componente ya existente, sin duplicar lógica). Al `onSaved`, cierra el drawer y recarga la tabla (`load()`), que a su vez llama a `onCountChange` para refrescar el badge.

### Render branch
Añadida la rama `{safeView === 'preinscripciones' && <PreinscripcionesView onCountChange={setPreinscripcionesCount} />}` justo antes de `{safeView === 'matriculas' && <Matriculas user={user} />}` (línea ~6486), siguiendo el mismo patrón de las demás ramas.

## Resultado de los builds
- Backend: `cd backend && npm run build` → **limpio**, sin errores (`nest build` termina sin output de error).
- Frontend: `cd frontend && npm run build` → **limpio** (`vite build`, 3916 módulos transformados, solo el warning habitual de tamaño de chunk >500kB, preexistente y no relacionado).

Nota de verificación adicional: se ejecutó también `npx tsc --noEmit` como chequeo extra (no es parte del script `npm run build` real, que usa `vite build`/esbuild sin type-check completo). Ese comando reporta ~90 errores `TS2604 (JSX element type 'Card' does not have any construct or call signatures)` **en absolutamente todos los usos de `<Card>` del fichero**, incluidos los preexistentes en vistas no tocadas (`Alumnos`, `Import`, etc.) — es un problema sistémico preexistente de versiones de tipos antd/@types/react, no introducido por este cambio. El único `<Card>` de `PreinscripcionesView` cae en ese mismo patrón preexistente y no representa una regresión nueva. No se detectó ningún error de tipos nuevo o distinto atribuible al código añadido.

## No se hizo
- No se desplegó (ni build de imagen Docker ni reinicio de contenedores).
- No se hizo ningún `git add`/`commit`/`stash`.
- No se tocó `STATUS_META`, el flujo de estados, ni la vista `Matriculas`.
