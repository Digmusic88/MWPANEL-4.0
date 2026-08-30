import type { Rubric } from '../hooks/useTaskRubrics';

export function buildRubricText(rubric: Rubric): string {
  const header = [rubric.name, rubric.description].filter(Boolean);
  const criteriaLines = (rubric.criteria || [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((c) => `${c.name}: ${c.description}`.trim());
  return [...header, ...criteriaLines].join('\n');
}
