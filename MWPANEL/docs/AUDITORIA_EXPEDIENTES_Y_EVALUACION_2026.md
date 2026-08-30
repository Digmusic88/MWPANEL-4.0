# Auditoría de expedientes y evaluación (31-07-2026)

## Alcance y criterio

Revisión estática del frontend, API, entidades y pruebas de MW Panel, contrastada con la normativa básica estatal vigente para Primaria, ESO y Bachillerato. El repositorio configura currículos y semillas de **Navarra**, por lo que se ha usado la Comunidad Foral como marco autonómico. Si la autorización administrativa del centro corresponde a otro territorio, esta matriz deberá sustituirse antes de producir documentos oficiales.

Referencias principales:

- Real Decreto 157/2022 (Primaria), artículos 23 a 29: https://www.boe.es/eli/es/rd/2022/03/01/157/con
- Real Decreto 217/2022 (ESO), evaluación, promoción y documentos oficiales: https://www.boe.es/eli/es/rd/2022/03/29/217/con
- Real Decreto 243/2022 (Bachillerato), artículos 20 a 33: https://www.boe.es/eli/es/rd/2022/04/05/243/con
- Modelos estatales de documentos de Primaria: https://www.boe.es/eli/es/res/2022/11/17/(1)/con
- LOPDGDD: https://www.boe.es/eli/es/lo/2018/12/05/3/con
- Navarra, evaluación de Primaria, Orden Foral 52/2023: https://www.educacion.navarra.es/web/dpto/normativa-primaria
- Navarra, evaluación/promoción/titulación de ESO, Orden Foral 53/2023: https://www.educacion.navarra.es/web/dpto/profesorado/curriculos-y-normativa/eso
- Navarra, evaluación/promoción/titulación de Bachillerato, Orden Foral 45/2023: https://www.educacion.navarra.es/web/dpto/profesorado/curriculos-y-normativa/bachillerato
- Navarra, reclamaciones, Orden Foral 49/2013 (referenciada en los portales anteriores).

## Resultado ejecutivo

MW Panel tiene una base pedagógica más rica que muchos cuadernos convencionales: tareas, exámenes, rúbricas, criterios, saberes, competencias, observación formativa, adaptaciones DUA, asistencia, informes y una escala interna común. También tiene publicación controlada y separación de acceso por rol.

Sin embargo, el sistema actual es un cuaderno de evaluación y seguimiento, no todavía un sistema completo de documentación académica oficial. El PDF denominado «boletín» no equivale por sí solo a expediente, historial ni acta oficial. Faltan flujos formales de sesión de evaluación, firma/visto bueno, cierre inmutable, diligencias, convocatorias, traslado, reclamaciones y documentos oficiales por etapa.

## Escalas de calificación: decisión recomendada

La escala propia del centro **0–100** debe conservarse como escala pedagógica interna y fuente de precisión. No debe sustituir la expresión oficial exigida en los documentos finales.

| Capa | Escala recomendada | Uso |
|---|---|---|
| Evidencias, tareas, rúbricas y analítica | 0–100 decimal | Escala propia del centro; cálculo y seguimiento |
| Progreso competencial | Niveles configurables + evidencia | Criterios, competencias específicas, saberes y descriptores |
| Primaria/ESO en documentos oficiales | IN, SU, BI, NT, SB | Proyección oficial según etapa y normativa aplicable |
| Bachillerato en documentos oficiales | 0–10 sin decimales; NP cuando proceda | Actas, expediente e historial |

La conversión debe ser una **proyección versionada y configurable por etapa/año**, no una sustitución del valor 0–100. Cada resultado oficial debe conservar: valor interno, valor oficial, regla de conversión, versión de la regla, autor/origen y fecha. La conversión visual actual es útil, pero no basta como evidencia formal.

Se corrigió durante esta auditoría una incoherencia: los DTO de expediente limitaban `finalGPA` y `numericValue` a 10 mientras entidades, cálculos y pantalla declaran 0–100.

## Capacidades presentes y valoración

| Área | Estado | Evidencia |
|---|---|---|
| Calificación interna 0–100 | Sólida, con deuda de unificación | `grade-scale.ts`, servicios centralizados y entidades de expediente |
| Criterios, saberes y competencias LOMLOE | Avanzada | módulos `criterion-assessment`, `competencies`, progreso LOMLOE |
| Evaluación formativa | Presente | observaciones, análisis y rúbricas |
| Periodos de evaluación | Presente | CRUD de `evaluation-periods` |
| Publicación/visibilidad | Presente | publicación de calificaciones y visibilidad del boletín |
| Expediente anual y sincronización | Presente | builder, sincronización individual/masiva y cierre anual |
| Boletín PDF | Presente | generación individual y de clase |
| Adaptaciones y medidas | Parcial | DUA se visualiza, pero no existe consolidación oficial completa |
| Control RGPD por rol | Bueno | comprobaciones alumno–profesor–familia y versiones privadas |
| Centralita administrativa | Incorporada en esta auditoría | listado, alertas, consulta, descarga, edición y acciones masivas |

## Carencias críticas (P0)

1. **Cierre formal, firmas y custodia.** No existe acta cerrada y firmada por el profesorado/tutor con visto bueno de dirección, sello de tiempo, hash y versión inmutable. El cierre de año crea snapshots, pero no acredita quién aprobó cada decisión ni impide toda modificación por endpoints ordinarios.
2. **Documentos oficiales diferenciados.** Faltan generadores separados para acta de evaluación, expediente académico oficial, historial académico, informe final de etapa/ciclo e informe personal por traslado. Deben incluir identificación del centro, norma curricular, matrícula, hitos, medidas, adaptaciones y decisiones.
3. **Sesión de evaluación colegiada.** Falta convocatoria/orden del día, asistentes, aportaciones del equipo docente, acuerdos, decisiones de promoción/permanencia/titulación y firma del acta.
4. **Trazabilidad de cambios de notas.** No hay un libro de auditoría académico transversal con valor anterior/nuevo, actor, motivo obligatorio, instante, evaluación y reapertura autorizada. Los historiales parciales de exámenes no cubren el conjunto.
5. **Bloqueo por periodos.** Los periodos tienen fechas, pero no un flujo completo borrador → revisión → publicado → cerrado → reabierto, con permisos distintos y prohibición backend de editar notas cerradas.
6. **Normativa por etapa y comunidad.** Las reglas de expresión, promoción, permanencia y titulación no pueden reducirse a umbrales automáticos. Deben configurarse por etapa, normativa autonómica y año; las decisiones colegiadas deben prevalecer y quedar motivadas.

## Carencias altas (P1)

1. Convocatorias ordinaria/extraordinaria, `NP`, materias pendientes y planes de recuperación, especialmente en Bachillerato.
2. Historial de cambios de centro, procedencia/destino, fecha de apertura/cierre, traslado y acuse de recepción.
3. Gestión de reclamaciones: solicitud, acceso a evidencias, plazos, revisión departamental/equipo docente, resolución, notificación y diligencia rectificativa.
4. Medidas de apoyo/refuerzo y adaptaciones consolidadas en el expediente oficial, con vigencia y responsables; evitar incluir diagnósticos o datos médicos no necesarios en documentos académicos.
5. Materias integradas en ámbitos y desglose exigido para movilidad; exenciones, convalidaciones y correspondencias.
6. Permanencias, promoción con materias no superadas, titulación, propuesta de título, nota media de etapa y media normalizada cuando corresponda.
7. Menciones/Matrícula de Honor y reglas específicas por administración educativa.
8. Evaluación inicial formal y planes derivados; el sistema tiene periodos, pero no el procedimiento documentado.
9. Exportación interoperable y entrega registrada: formato estructurado además del PDF, versión del esquema, acuse de descarga/entrega y revocación controlada.
10. Pruebas de autorización específicas para todas las mutaciones académicas. Varios endpoints permiten `TEACHER, ADMIN`; debe comprobarse siempre asignación real a materia/grupo, no solo acceso general al alumno.

## Mejoras pedagógicas y operativas (P2)

1. Panel de cobertura: criterios previstos/evaluados, instrumentos asociados, número y diversidad de evidencias y criterios sin evidencia.
2. Moderación/calibración entre docentes y detección explicable de desviaciones, sin decisiones automáticas sobre el alumno.
3. Simulador transparente de calificación final 0–100 y su proyección oficial, mostrando pesos, redondeos y datos ausentes.
4. Flujo de recuperación y refuerzo conectado con los criterios no alcanzados.
5. Comentarios cualitativos con catálogo común, pero siempre editables y atribuibles al docente.
6. Alertas de calidad antes de publicar/cerrar: alumnado sin nota, pesos que no suman 100, instrumentos sin criterios, nota oficial divergente, adaptaciones no reflejadas y faltas pendientes de justificar.
7. Comparación longitudinal por alumno y cohorte preservando cambios curriculares entre años.
8. Accesibilidad: navegación completa por teclado, etiquetas de formularios, contraste y PDF accesible.

## Centralita incorporada

La ruta administrativa de Expedientes ahora ofrece:

- una fila por alumno, incluso si carece de expediente;
- indicadores de cobertura, ausencias, expedientes incompletos y promoción;
- filtro por año, texto y estado de revisión;
- generación masiva y sincronización individual;
- consulta de notas 0–100, proyección LOMLOE, criterios/saberes y adaptaciones;
- descarga de boletín PDF;
- modificación administrativa de estado, media final, faltas, retrasos, promoción y observaciones;
- separación explícita entre datos administrativos editables y resultados por asignatura sincronizados desde evaluación.

## Hoja de ruta propuesta

### Fase 1 — integridad y cierre

- Auditoría inmutable de cambios, motivo obligatorio y control de reapertura.
- Estados formales de evaluación y bloqueo backend.
- Validaciones previas al cierre y tablero de incidencias.
- Matriz normativa de la comunidad autónoma y etapas reales del centro.

### Fase 2 — documentación oficial

- Sesiones y actas de evaluación con firmas y visto bueno.
- Expediente/historial/informes de traslado y final de etapa con plantillas versionadas.
- Convocatorias, pendientes, promoción, permanencia y titulación.

### Fase 3 — garantías y calidad pedagógica

- Reclamaciones, diligencias y entrega registrada.
- Cobertura de criterios/evidencias, moderación y analítica de coherencia.
- Interoperabilidad y exportación estructurada.

## Criterio de aceptación antes de denominarlo “expediente oficial”

No debe presentarse un documento como oficial hasta que una prueba por etapa demuestre: campos obligatorios, expresión correcta de resultados, norma curricular, decisiones, adaptaciones/medidas, firmas requeridas, visto bueno, cierre inmutable, trazabilidad, custodia, descarga autorizada y modelo autonómico vigente.
