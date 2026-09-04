-- Solo lectura. No promociona docentes ni modifica datos.
-- Uso sugerido:
--   docker exec -i mw-panel-db-prod psql -X -U mwpanel -d mwpanel \
--     < scripts/teacher-replication-preflight.sql

\set ON_ERROR_STOP on
BEGIN;
SET TRANSACTION READ ONLY;

SELECT 'duplicate_user_id' AS issue, user_id::text AS key, count(*)::int AS affected
  FROM secretaria.teachers
 WHERE user_id IS NOT NULL
 GROUP BY user_id
HAVING count(*) > 1
UNION ALL
SELECT 'duplicate_mwpanel_teacher_id', mwpanel_teacher_id::text, count(*)::int
  FROM secretaria.teachers
 WHERE mwpanel_teacher_id IS NOT NULL
 GROUP BY mwpanel_teacher_id
HAVING count(*) > 1
ORDER BY issue, key;

SELECT st.id AS secretaria_teacher_id,
       CASE
         WHEN NOT st.is_active THEN 'inactive_local'
         WHEN st.user_id IS NULL THEN 'no_account'
         WHEN u.id IS NULL THEN 'identity_missing'
         WHEN NOT u."isActive" THEN 'user_inactive'
         WHEN u.role::text <> 'teacher' THEN 'role_mismatch'
         WHEN st.mwpanel_teacher_id IS NOT NULL
              AND (linked.id IS NULL OR linked."userId" IS DISTINCT FROM st.user_id)
           THEN 'link_conflict'
         WHEN st.mwpanel_teacher_id IS NOT NULL
              AND by_user.id IS DISTINCT FROM st.mwpanel_teacher_id
           THEN 'link_conflict'
         WHEN st.mwpanel_teacher_id IS NOT NULL
              AND by_user.id = st.mwpanel_teacher_id
              AND up.id IS NOT NULL
           THEN 'linked'
         ELSE 'ready'
       END AS replication_state,
       (up.id IS NULL AND st.user_id IS NOT NULL) AS missing_profile,
       (SELECT count(*)::int FROM secretaria.groups g WHERE g.teacher_id=st.id) AS affected_groups
  FROM secretaria.teachers st
  LEFT JOIN public.users u ON u.id=st.user_id
  LEFT JOIN public.user_profiles up ON up."userId"=st.user_id
  LEFT JOIN public.teachers by_user ON by_user."userId"=st.user_id
  LEFT JOIN public.teachers linked ON linked.id=st.mwpanel_teacher_id
 ORDER BY replication_state, st.id;

ROLLBACK;
