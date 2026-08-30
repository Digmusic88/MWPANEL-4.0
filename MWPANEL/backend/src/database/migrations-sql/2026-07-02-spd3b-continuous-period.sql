-- SP-D3b: periodo CONTINUOUS por año académico para la capa de criterios LOMLOE
INSERT INTO evaluation_periods (name, type, "startDate", "endDate", "isActive", "academicYearId")
SELECT 'Evaluación continua', 'continuous',
       COALESCE(MIN(ep."startDate"), ay."startDate"),
       COALESCE(MAX(ep."endDate"), ay."endDate"),
       ay."isCurrent", ay.id
FROM academic_years ay
LEFT JOIN evaluation_periods ep ON ep."academicYearId" = ay.id
WHERE NOT EXISTS (SELECT 1 FROM evaluation_periods e2 WHERE e2."academicYearId" = ay.id AND e2.type = 'continuous')
GROUP BY ay.id, ay."startDate", ay."endDate", ay."isCurrent";
