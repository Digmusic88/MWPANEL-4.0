interface RubricScaleInput {
  criteria: Array<{ id: string; weight: number }>;
  levels: Array<{ id: string; scoreValue: number }>;
}

export interface RubricGradeResult {
  centerGrade: number;
  lomloeGrade: number;
  completedCriteria: number;
}

export const calculateRubricGrade = (
  rubric: RubricScaleInput,
  selectedCells: Record<string, string>,
): RubricGradeResult => {
  const levelScores = rubric.levels
    .map(level => Number(level.scoreValue))
    .filter(Number.isFinite);
  const maxLevelScore = levelScores.length > 0 ? Math.max(...levelScores) : 0;
  const totalWeight = rubric.criteria.reduce((sum, criterion) => {
    const weight = Number(criterion.weight);
    return sum + (Number.isFinite(weight) && weight > 0 ? weight : 0);
  }, 0);

  if (maxLevelScore <= 0 || totalWeight <= 0) {
    return { centerGrade: 0, lomloeGrade: 0, completedCriteria: 0 };
  }

  let centerGrade = 0;
  let completedCriteria = 0;
  for (const criterion of rubric.criteria) {
    const level = rubric.levels.find(item => item.id === selectedCells[criterion.id]);
    if (!level) continue;
    const score = Number(level.scoreValue);
    const weight = Number(criterion.weight);
    if (!Number.isFinite(score) || !Number.isFinite(weight)) continue;
    centerGrade += Math.max(0, Math.min(1, score / maxLevelScore))
      * (Math.max(0, weight) / totalWeight)
      * 100;
    completedCriteria += 1;
  }

  centerGrade = Math.round(centerGrade * 100) / 100;
  return {
    centerGrade,
    lomloeGrade: Math.round(centerGrade * 10) / 100,
    completedCriteria,
  };
};
