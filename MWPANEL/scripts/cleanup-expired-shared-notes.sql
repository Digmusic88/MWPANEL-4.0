-- ============================================
-- SCRIPT DE LIMPIEZA AUTOMÁTICA DIARIA
-- Elimina comparticiones de apuntes expiradas
-- ============================================
-- 
-- DESCRIPCIÓN:
-- Este script marca como 'revoked' todas las comparticiones
-- de apuntes que tienen fecha de expiración y han expirado.
-- Se ejecuta diariamente a las 2:00 AM via cron job.
--
-- SEGURIDAD:
-- - NO elimina los apuntes originales
-- - Solo cambia el estado de compartición
-- - Mantiene historial para auditoría
-- ============================================

BEGIN;

-- Log del inicio de la limpieza
DO $$
DECLARE
    cleanup_start_time TIMESTAMP := NOW();
BEGIN
    RAISE NOTICE '🧹 INICIANDO LIMPIEZA AUTOMÁTICA: %', cleanup_start_time;
END
$$;

-- Contar registros que necesitan limpieza antes del proceso
DO $$
DECLARE
    expired_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO expired_count
    FROM shared_notes 
    WHERE status = 'active' 
      AND "expiresAt" IS NOT NULL 
      AND "expiresAt" < NOW();
    
    RAISE NOTICE '📊 COMPARTICIONES EXPIRADAS ENCONTRADAS: %', expired_count;
END
$$;

-- Realizar la limpieza: cambiar status de 'active' a 'revoked'
DO $$
DECLARE
    cleaned_count INTEGER;
    total_active INTEGER;
    total_revoked INTEGER;
    total_shared INTEGER;
BEGIN
    -- Ejecutar UPDATE y obtener count de filas afectadas
    UPDATE shared_notes 
    SET 
        status = 'revoked',
        "updatedAt" = NOW()
    WHERE 
        status = 'active' 
        AND "expiresAt" IS NOT NULL 
        AND "expiresAt" < NOW();
    
    -- Obtener número de filas afectadas
    GET DIAGNOSTICS cleaned_count = ROW_COUNT;
    
    -- Obtener estadísticas finales
    SELECT 
        COUNT(*) FILTER (WHERE status = 'active'),
        COUNT(*) FILTER (WHERE status = 'revoked'),
        COUNT(*)
    INTO total_active, total_revoked, total_shared
    FROM shared_notes;
    
    RAISE NOTICE '✅ LIMPIEZA COMPLETADA: % comparticiones marcadas como revocadas', cleaned_count;
    RAISE NOTICE '📈 ESTADÍSTICAS FINALES:';
    RAISE NOTICE '   - Total comparticiones: %', total_shared;
    RAISE NOTICE '   - Activas: %', total_active;
    RAISE NOTICE '   - Revocadas: %', total_revoked;
    RAISE NOTICE '🕐 LIMPIEZA FINALIZADA: %', NOW();
END
$$;

COMMIT;

-- ============================================
-- VERIFICACIÓN FINAL
-- ============================================
-- Verificar que no queden comparticiones expiradas activas
DO $$
DECLARE
    remaining_expired INTEGER;
BEGIN
    SELECT COUNT(*) INTO remaining_expired
    FROM shared_notes 
    WHERE status = 'active' 
      AND "expiresAt" IS NOT NULL 
      AND "expiresAt" < NOW();
    
    IF remaining_expired > 0 THEN
        RAISE WARNING '⚠️ ADVERTENCIA: Quedan % comparticiones expiradas sin limpiar', remaining_expired;
    ELSE
        RAISE NOTICE '✅ VERIFICACIÓN: No quedan comparticiones expiradas activas';
    END IF;
END
$$;