-- Script para corregir los tipos de evaluación de las tareas existentes
-- Este script identifica tareas que deberían tener diferentes tipos de evaluación
-- basándose en su título y contenido

-- 1. Actualizar tareas que contienen "emoji" en el título a tipo emoji
UPDATE tasks 
SET "valuationType" = 'emoji' 
WHERE "taskType" = 'exam' 
  AND LOWER(title) LIKE '%emoji%';

-- 2. Actualizar tareas que contienen "rubrica" o "rúbrica" en el título a tipo rubric
UPDATE tasks 
SET "valuationType" = 'rubric' 
WHERE "taskType" = 'exam' 
  AND (LOWER(title) LIKE '%rubrica%' OR LOWER(title) LIKE '%rúbrica%');

-- 3. Mostrar el estado actual de las tareas de examen
SELECT 
  id,
  title,
  "valuationType",
  "taskType",
  "createdAt"
FROM tasks 
WHERE "taskType" = 'exam'
ORDER BY "createdAt" DESC;

-- 4. Contar tareas por tipo de evaluación
SELECT 
  "valuationType",
  COUNT(*) as total_tasks
FROM tasks 
WHERE "taskType" = 'exam'
GROUP BY "valuationType";