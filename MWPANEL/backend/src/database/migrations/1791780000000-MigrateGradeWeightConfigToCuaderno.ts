import { MigrationInterface, QueryRunner } from 'typeorm';

export class MigrateGradeWeightConfigToCuaderno1791780000000 implements MigrationInterface {
  name = 'MigrateGradeWeightConfigToCuaderno1791780000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE grade_configurations
      SET weight_configuration = jsonb_build_object(
        'cuaderno', jsonb_build_object(
          'weight', 100 - COALESCE((weight_configuration->'criteria'->>'weight')::numeric, 0),
          'enabled', true,
          'minimumItems', 1,
          'scale', 'numeric_0_100'
        )
      ) || CASE
        WHEN weight_configuration ? 'criteria'
        THEN jsonb_build_object('criteria', weight_configuration->'criteria')
        ELSE '{}'::jsonb
      END
      WHERE NOT (weight_configuration ? 'cuaderno')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Migración de DATOS (no de esquema): no hay forma segura de reconstruir el
    // reparto exacto por tipo (exams/tasks/activities) que cada config tenía antes
    // de migrar, ya que esta información se pierde intencionadamente (ver spec,
    // sección 2 — "se pierde"). Restaurar requiere el backup tomado antes del
    // despliegue (protocolo de CLAUDE.md), no un `down` automático.
    throw new Error(
      'No reversible automáticamente: restaurar grade_configurations desde el backup pre-despliegue (ver CLAUDE.md).',
    );
  }
}
