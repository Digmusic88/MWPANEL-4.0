import { AIInsightsService } from './ai-insights.service';
import { GradeComponent } from '../entities/grade-configuration.entity';

describe('AIInsightsService internal 0-100 scale', () => {
  const service = new AIInsightsService();
  const configuration = { passingGrade: 50 } as any;

  const component = (score: number) => ({
    component: GradeComponent.TASKS,
    rawScore: score,
    normalizedScore: score,
    weight: 100,
    weightedScore: score,
    itemCount: 3,
    lastUpdate: new Date(),
    sourceIds: [],
    confidence: 1,
  });

  it('classifies normalized scores with 0-100 thresholds', async () => {
    const insights = await service.generateStudentInsights(
      { id: 'student-1' },
      [component(8.5), component(75)],
      configuration,
    );

    expect(insights.strengthAreas).toContain('Buen nivel en Tareas');
    expect(insights.improvementAreas).toContain('Necesita reforzar Tareas');
    expect(insights.competencyAlignment['Competencia en resolución de problemas'].score).toBe(75);
    expect(insights.competencyAlignment['Competencia en resolución de problemas'].level).toBe('Notable');
  });

  it('keeps predictions on the internal 0-100 scale', async () => {
    const insights = await service.generateStudentInsights(
      { id: 'student-1' },
      [component(80)],
      configuration,
      [{ finalGrade: 60 }, { finalGrade: 80 }],
    );

    expect(insights.learningProgress.trajectory).toBe('accelerating');
    expect(insights.learningProgress.predictedOutcome).toBe(100);
  });

  it('handles an empty breakdown without producing NaN', async () => {
    const insights = await service.generateStudentInsights(
      { id: 'student-1' },
      [],
      configuration,
    );

    expect(insights.learningProgress.predictedOutcome).toBe(0);
  });
});
