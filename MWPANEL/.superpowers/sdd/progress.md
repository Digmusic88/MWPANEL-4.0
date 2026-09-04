# Tanda A — Endpoints rotos (auditoría viva rol-por-rol)

BRANCH_BASE: (working tree = producción)
Backup: /opt/mw-panel/backups/pre-tandaA-endpoints-20260708-210925.sql.gz (verificado)

Verificación previa (todos CONFIRMED) en /opt/.superpowers/audit/verify-{teacher,admin,student,family}.md

## Bloque BACKEND — ✅ DESPLEGADO Y VERIFICADO 2026-07-08
- [x] BE-A3: GET /evaluations/export (XLSX vía librería xlsx, ADMIN, ruta antes de :id)
- [x] BE-A4: DELETE /calendar/admin/templates/:id (⚠️ plantillas son stubs estáticos sin persistencia — quita el 404 pero el borrado es cosmético; feature de persistencia pendiente)
- [x] BE-S2: POST /recursos/:id/favorite (tabla resource_favorites + toggleFavorite YA existían; solo faltaba la ruta)
- [x] BE-T5: GET/PATCH /teachers/me/settings + tabla nueva teacher_settings (jsonb, merge no-destructivo, contract-safe; SQL aplicado a mano + migración registrada)
- [x] BE-DEPLOY: ultra-fast-rebuild 228s, 4 rutas Mapped, RestartCount=0, contrato Secretaría ✓

## Bloque FRONTEND — ✅ DESPLEGADO Y VERIFICADO 2026-07-08
- [x] FE-1: correcciones puras (S1,S3,T1,T3,T4,A1,A2) — 6 ficheros; enum DUA corregido a APPROVED/REJECTED
- [x] FE-A3fe: AdminEvaluationsPage export — blob download ok, filtros limpiados
- [x] FE-2: T2 ActivitiesPage assess → POST + assessment.student.id (POST actualiza filas pre-sembradas)
- [x] FE-3: T6 studentReportsService → qualitative-reports (7 limpias, 1 parcial subjects=[], 1 desactivada). NOTA: la pantalla viva usa qualitativeReportService.ts; este servicio parece huérfano de navegación
- [x] FE-4: T7 TeacherCalendarPage → /class-groups/my-classes + classGroupIds[]
- [x] FE-5: Family Notificaciones cableado GET-merge-PUT + BUG BACKEND arreglado (DTO sin decoradores → whitelist vaciaba el body; PUT era no-op). Verificado E2E persiste.
- [x] FE-DEPLOY: build 33s (aislado; el 1er intento murió OOM por rebuild backend concurrente) + cp a frontend-dist + front 200

## Extra backend (fuera de plan, necesario): family-notification-preferences DTO decorado con class-validator (redeploy backend, verificado E2E PUT persiste).

## Limitaciones conocidas (documentadas, no bloqueantes)
- A4: plantillas de calendario son stubs estáticos sin persistencia → el borrado quita el 404 pero es cosmético (reaparecen al refrescar). Persistir plantillas = feature aparte.
- Family: solo la pestaña Notificaciones quedó cableada; Comunicación/Contacto emergencia/Permisos por hijo/Privacidad-RGPD NO tienen backend (proyecto aparte). Mapeo digest lossy; algunos campos UI marcados "(próximamente)".
- T6: el servicio arreglado parece huérfano de navegación (la pantalla viva usa otro servicio ya correcto).

## Ledger
Tanda A COMPLETA: 15 hallazgos confirmados + 1 bug backend extra, todo desplegado y verificado 2026-07-08. Backup pre-tandaA-endpoints-20260708-210925.sql.gz.
Tanda D+F COMPLETA (2026-07-08): 13 arreglos frontend (crashes null teacher/admin/student/family + nota 0 visible + HTML blog). Build+deploy, front 200. Reportes impl-D-*.md.
Tanda C COMPLETA (2026-07-08): 5 ficheros frontend (TeacherDashboard %reales, AdminProfile/AdminGrades sin fake, FamilyProfile sin Math.random+unread reales, student ProfilePage sin EST001) + backend student-notes.service.ts (conteo real profesores). Backend+frontend desplegados, RestartCount=0, contrato ✓.
Tanda B COMPLETA (2026-07-08): 13 ficheros frontend (teacher/admin/family). Unos cableados a real (Limpieza Masiva, Backup, curriculum-generation, duplicar workspace, contactar por fila), resto honest-disabled "Próximamente". Deploy front 200. ⚠️ 2 agentes usaron git stash (verificado sin daño, drift intacto). Reportes impl-B-*.md.
Tanda E COMPLETA (2026-07-08): la mayoría de candidatas son huérfanas puras (ya no se sirven, tree-shaken → se dejan, sin riesgo). Única acción: desconectada la ruta rota MonitoringDashboard (backend nunca registrado) de AdminDashboard.tsx (ruta + import lazy; no estaba en menú). Deploy front 200. Reporte impl-E-deadpages.md.

## AUDITORÍA VIVA ROL-POR-ROL — TODAS LAS TANDAS COMPLETAS 2026-07-08 (A,B,C,D,E,F).

## Hallazgos extra pendientes (fuera de tandas, para follow-up):
- CoordinationPage: barra de filtros (search/is_active/permission_level/fechas) ignorada por el backend GET /coordination/sheets (sin @Query params). Bug real, requiere backend.
- Family: 4 pestañas de ajustes (Comunicación/Contacto-emergencia/Permisos-hijo/Privacidad) sin backend → ahora honestas "Próximamente", pendiente construir backend si se quiere funcionalidad real.
- A4 plantillas calendario sin persistencia (feature aparte).
