-- SP-D3a: tablas puente N:M trabajo <-> criterio de evaluación LOMLOE
CREATE TABLE IF NOT EXISTS task_evaluation_criteria (
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  evaluation_criterion_id uuid NOT NULL REFERENCES evaluation_criteria(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, evaluation_criterion_id)
);
CREATE INDEX IF NOT EXISTS idx_task_eval_crit_task ON task_evaluation_criteria(task_id);
CREATE INDEX IF NOT EXISTS idx_task_eval_crit_crit ON task_evaluation_criteria(evaluation_criterion_id);

CREATE TABLE IF NOT EXISTS activity_evaluation_criteria (
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  evaluation_criterion_id uuid NOT NULL REFERENCES evaluation_criteria(id) ON DELETE CASCADE,
  PRIMARY KEY (activity_id, evaluation_criterion_id)
);
CREATE INDEX IF NOT EXISTS idx_act_eval_crit_act ON activity_evaluation_criteria(activity_id);
CREATE INDEX IF NOT EXISTS idx_act_eval_crit_crit ON activity_evaluation_criteria(evaluation_criterion_id);
