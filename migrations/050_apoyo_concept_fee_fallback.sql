-- Apoyo: las cuotas mensuales siguen resolviéndose por etapa + horas, pero
-- matrícula/material pueden heredar la tarifa general existente del servicio.
-- Esto evita que una matrícula de Apoyo sin etapa o sin tramo fijo quede sin
-- reserva aunque haya una tarifa de matrícula configurada para APOYO.

CREATE OR REPLACE FUNCTION secretaria.fn_resolve_apoyo_fee(p_enrollment_id uuid, p_concept text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  v_year uuid; v_level secretaria.apoyo_level; v_hours numeric;
  v_service uuid; v_group uuid; v_program uuid;
  v_tier_hours numeric; v_tier_amount numeric;
BEGIN
  SELECT e.academic_year_id, e.apoyo_level, e.service_id, e.group_id, g.program_id
    INTO v_year, v_level, v_service, v_group, v_program
  FROM secretaria.enrollments e
  LEFT JOIN secretaria.groups g ON g.id=e.group_id
  WHERE e.id=p_enrollment_id;

  IF p_concept = 'mensualidad' THEN
    IF v_level IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(SUM(hours),0) INTO v_hours
    FROM secretaria.apoyo_assignments WHERE enrollment_id=p_enrollment_id;
    IF v_hours <= 0 THEN RETURN NULL; END IF;

    SELECT hours, amount INTO v_tier_hours, v_tier_amount
    FROM secretaria.apoyo_fee_tiers
    WHERE academic_year_id=v_year AND etapa=v_level AND concept='mensualidad'
      AND is_active AND hours IS NOT NULL AND hours <= v_hours
    ORDER BY hours DESC LIMIT 1;

    IF v_tier_hours IS NULL THEN
      SELECT hours, amount INTO v_tier_hours, v_tier_amount
      FROM secretaria.apoyo_fee_tiers
      WHERE academic_year_id=v_year AND etapa=v_level AND concept='mensualidad'
        AND is_active AND hours IS NOT NULL
      ORDER BY hours ASC LIMIT 1;
    END IF;

    IF v_tier_hours IS NULL OR v_tier_hours=0 THEN RETURN NULL; END IF;
    IF v_hours=v_tier_hours THEN RETURN v_tier_amount; END IF;
    RETURN ROUND(v_tier_amount * v_hours / v_tier_hours, 2);
  END IF;

  -- Primero respeta un importe fijo por etapa, si se ha configurado.
  IF v_level IS NOT NULL THEN
    SELECT amount INTO v_tier_amount
    FROM secretaria.apoyo_fee_tiers
    WHERE academic_year_id=v_year AND etapa=v_level
      AND concept=p_concept::secretaria.fee_concept AND is_active AND hours IS NULL
    LIMIT 1;
    IF v_tier_amount IS NOT NULL THEN RETURN v_tier_amount; END IF;
  END IF;

  -- Si no existe tramo fijo, usa la misma cadena grupo → programa → servicio
  -- que el resto de servicios. En producción ya existe la matrícula general
  -- de APOYO; antes quedaba inaccesible por la rama especial.
  IF v_group IS NOT NULL THEN
    SELECT amount INTO v_tier_amount FROM secretaria.fee_schedules
    WHERE academic_year_id=v_year AND concept=p_concept::secretaria.fee_concept
      AND is_active AND group_id=v_group
    ORDER BY amount DESC LIMIT 1;
    IF v_tier_amount IS NOT NULL THEN RETURN v_tier_amount; END IF;
  END IF;
  IF v_program IS NOT NULL THEN
    SELECT amount INTO v_tier_amount FROM secretaria.fee_schedules
    WHERE academic_year_id=v_year AND concept=p_concept::secretaria.fee_concept
      AND is_active AND program_id=v_program AND group_id IS NULL
    ORDER BY amount DESC LIMIT 1;
    IF v_tier_amount IS NOT NULL THEN RETURN v_tier_amount; END IF;
  END IF;
  SELECT amount INTO v_tier_amount FROM secretaria.fee_schedules
  WHERE academic_year_id=v_year AND concept=p_concept::secretaria.fee_concept
    AND is_active AND service_id=v_service AND program_id IS NULL AND group_id IS NULL
  ORDER BY amount DESC LIMIT 1;
  RETURN v_tier_amount;
END; $function$;
