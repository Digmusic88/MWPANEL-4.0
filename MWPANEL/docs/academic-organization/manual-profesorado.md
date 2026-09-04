# Manual del profesorado

## 1. Dónde entrar

En MW Panel, abrir **Mis grupos docentes** o navegar a `/teacher/groups`. La
pantalla solo muestra las autorizaciones propias y los grupos donde el usuario
es docente visible. El curso se selecciona en la parte superior.

La funcionalidad está activa en producción desde el **2026-09-01** y 2026-2027
es el único curso actual. La estructura trasladada a ese curso nació en
borrador seguro, sin alumnado, sesiones ni capacidades habilitadas. Por eso un
grupo o botón puede no aparecer hasta que Administración revise y active la
autorización correspondiente; no es un error de sincronización ni debe
resolverse reutilizando un grupo del curso anterior.

El cierre productivo incluyó smokes de roles e IDOR con los resultados
esperados y un E2E Cypress real contra la plataforma. Si el alcance mostrado no
coincide con su autorización, recargue y comunique la incidencia; no intente
acceder mediante una URL o un ID de otro grupo.

Las capacidades no proceden del rol genérico de profesor, sino de cada
autorización:

- **Puede crear grupos**.
- **Gestiona alumnado**.
- **Gestiona horario**.

La autorización debe estar `active`. Una capacidad desactivada deja su botón
inhabilitado; no es un error de la cuenta.

## 2. Qué puede consultar

- Resumen de sus grupos, pertenencias y sesiones.
- Sus asignaciones y alcance autorizado.
- Ficha contextual, profesorado, sesiones y roster de sus grupos visibles.
- Solicitudes de transferencia propias o dirigidas a un grupo del que es
  titular, aunque solo Administración puede resolverlas.

Ser co-docente, apoyo o sustituto permite ver el grupo, pero las mutaciones
actuales se validan contra el titular de la autorización. Si necesita actuar,
Administración debe revisar el modelo de autorización; no se comparte la
sesión del titular.

El contexto devuelve por separado el ID del vínculo docente y el `teacherId`.
No use el ID del profesor como si fuera el vínculo que Administración debe
editar/finalizar.

## 3. Crear un grupo autorizado

1. Pulsar **Grupo docente**.
2. Seleccionar una asignación activa de la lista.
3. Escribir el nombre del grupo.
4. Elegir únicamente grupos base ofrecidos por el formulario.
5. Indicar horas semanales, vigencia y motivo.
6. Confirmar y comprobar que el grupo aparece.

No se permite una fecha inicial anterior al día actual del centro ni una
vigencia fuera de la autorización. El grupo creado desde una autorización
activa nace activo, aunque algún mensaje de interfaz pueda usar la palabra
“borrador”; la etiqueta de estado es la referencia.

Si no aparece ninguna asignación, revisar con Administración que sea titular,
que esté activa, que la vigencia incluya las fechas y que
`canCreateGroups` esté concedido.

Un profesor puede editar nombre, horas, grupos base y vigencia del grupo solo
si sigue siendo titular de una autorización propia `active` con
`canCreateGroups = true`, siempre sin efecto retroactivo y sin dejar actividad
histórica fuera. Activar un borrador/legacy revalida esas mismas condiciones.
Finalizar y archivar siguen reservados a Administración.

## 4. Gestionar alumnado

1. En el grupo destino, pulsar **Alumnado**.
2. Buscar al alumno en la bolsa y elegir una fecha efectiva no retroactiva.
3. La bolsa solo contiene alumnado con grant docente vigente para ese curso.
4. Pulsar **Revisar alta**.
5. Comprobar destino, grupos afectados, conflictos y familias afectadas.
6. Escribir un motivo de al menos 10 caracteres.
7. Confirmar la incorporación o solicitar transferencia.

### Resultado directo

Si no hay un origen conflictivo, o si el profesor controla todos los grupos
origen implicados con capacidad de alumnado, la operación se completa. El grupo
anterior incompatible se cierra desde la fecha efectiva y se conserva en el
historial.

### Solicitud de aprobación

Si un origen pertenece a otro profesor, la pantalla crea una solicitud para
Administración. Esto no mueve todavía al alumno. No repetir la solicitud ni
acordar un cambio por fuera del sistema: esperar la decisión y recargar.

### Situación cambiada

Si alguien modifica grupo, horario o pertenencia después del preview, el
backend rechaza la confirmación como caducada. Repetir la revisión desde cero;
el hash anterior no debe reutilizarse.

### Incorporación por lote

Si la interfaz ofrece selección múltiple, el preview admite de 1 a 100 alumnos.
El lote es atómico: un caso que requiere aprobación, ya pertenece al destino o
cambió desde la revisión bloquea a todos. No hubo altas parciales; resolver el
caso indicado y repetir el preview completo.

## 5. Crear una sesión

Solo está disponible con `canManageSchedule` en una autorización activa.

1. Pulsar **Horario** en el grupo o **Sesión**.
2. Seleccionar grupo, día, franja, aula y vigencia.
3. Elegir recurrencia:
   - semanal;
   - semana A/B, indicando paridad;
   - quincenal, indicando paridad;
   - puntual, indicando fecha concreta.
4. Pulsar **Comprobar impacto**.
5. Revisar todos los conflictos. Una excepción autorizada se muestra, pero no
   bloquea; cualquier conflicto no autorizado impide confirmar.
6. Confirmar la sesión.

La fecha inicial no puede ser anterior al día actual del centro. Franjas y
aulas se limitan a la autorización cuando esta definió una lista. El profesor
no puede registrar cancelaciones, sustituciones, cambios excepcionales ni
autorizar solapamientos: debe solicitarlos a Administración con motivo y fecha.

Editar/mover una serie o archivarla conserva el protocolo preview→confirmación.
Solo es posible dentro de `canManageSchedule`; no se admiten cambios o archivos
retroactivos del profesorado.

## 6. Asistencia por sesión

La asistencia diaria habitual continúa disponible y no se reemplaza. Cuando la
vista de asistencia por sesión corresponda al grupo y ocurrencia:

1. elegir una fecha no futura donde exista una ocurrencia real;
2. revisar el roster efectivo de esa fecha;
3. marcar de 1 a 100 alumnos y escribir el motivo;
4. guardar con las versiones de sesión y grupo cargadas y, al corregir, con la
   versión de cada registro; ante conflicto, recargar.

Solo puede escribir el docente efectivo de esa ocurrencia —incluido un
sustituto vigente— y únicamente en el curso actual. Un cambio posterior de
grupo, aula o franja no reescribe el snapshot histórico guardado. Estudiante y
familia, cuando consuman esta ruta, solo leen su propio registro autorizado.

El calendario lectivo puede consultarse para entender días sin clase. No se
gestiona desde el perfil docente y un aviso de `calendar_events` no equivale por
sí solo a día no lectivo.

## 7. Actualizaciones simultáneas

Las pestañas abiertas reciben un aviso y recargan cuando cambia una asignación,
grupo, pertenencia, sesión o transferencia que afecta al usuario. Aun así:

- no confirme un modal que quedó abierto mucho tiempo sin revisar;
- ante “modificado por otra persona”, cierre, recargue y vuelva a empezar;
- ante timeout, no cambie los datos para “probar otra vez”; primero compruebe
  si la operación ya aparece;
- si el soporte técnico pide un reintento de red, debe conservarse la misma
  clave de idempotencia y el mismo cuerpo.

El sistema no combina automáticamente dos decisiones distintas. Versiones,
hashes y locks protegen la última revisión confirmada.

## 8. Qué no hacer

- No pedir rol admin para evitar una capacidad denegada.
- No crear un segundo grupo para simular un cambio de nombre o corregir un ID.
- No incorporar un alumno con otra fecha para eludir un conflicto.
- No mantener listas paralelas como fuente de pertenencia.
- No compartir cuentas ni tokens.
- No copiar rosters, nombres o motivos a canales generales de soporte.

## 9. Cómo informar una incidencia

Enviar únicamente:

- pantalla y curso, usando un entorno/caso sintético cuando sea posible;
- acción intentada;
- hora aproximada y zona `Europe/Madrid`;
- código o texto seguro del error;
- `correlationId` si la respuesta lo mostró;
- si el estado apareció tras recargar.

No adjuntar nombres, correos, capturas de alumnado, JWT ni el contenido del
motivo. Soporte puede localizar la auditoría con el identificador técnico y los
permisos adecuados.
