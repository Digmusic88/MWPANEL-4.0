export interface DailyLoadInputs {
  classesToday: number;
  gradingPending: number;
  staffTasksPending: number;
}

export const DAILY_LOAD_CONFIG = {
  weights: {
    classesToday: 1.5,
    gradingPending: 2,
    staffTasksPending: 1,
  },
  thresholds: {
    medium: 7,
    intense: 15,
  },
} as const;

export function calculateDailyLoad(input: DailyLoadInputs, config = DAILY_LOAD_CONFIG) {
  const score =
    Math.max(0, input.classesToday) * config.weights.classesToday
    + Math.max(0, input.gradingPending) * config.weights.gradingPending
    + Math.max(0, input.staffTasksPending) * config.weights.staffTasksPending;
  const level = score >= config.thresholds.intense ? 'intense' : score >= config.thresholds.medium ? 'medium' : 'calm';
  return { score: Math.round(score * 10) / 10, level } as const;
}
