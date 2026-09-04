import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

interface SecretariaAcademicYearRow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  mwPanelAcademicYearId: string | null;
}

interface MwPanelAcademicYearRow {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface AcademicYearLinkResult {
  status: 'linked' | 'already_linked';
  changed: boolean;
  secretariaYear: SecretariaAcademicYearRow;
  mwPanelAcademicYear: MwPanelAcademicYearRow;
}

@Injectable()
export class AcademicYearLinkService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async linkExact(secretariaYearId: string): Promise<AcademicYearLinkResult> {
    return this.dataSource.transaction((manager) =>
      this.linkExactInTransaction(manager, secretariaYearId),
    );
  }

  private async linkExactInTransaction(
    manager: EntityManager,
    secretariaYearId: string,
  ): Promise<AcademicYearLinkResult> {
    const secretariaRows: SecretariaAcademicYearRow[] = await manager.query(
      `SELECT id, label, start_date AS "startDate", end_date AS "endDate",
              mwpanel_academic_year_id AS "mwPanelAcademicYearId"
         FROM secretaria.academic_years
        WHERE id = $1
        FOR UPDATE`,
      [secretariaYearId],
    );
    const secretariaYear = secretariaRows[0];
    if (!secretariaYear) {
      throw new NotFoundException('Curso de Secretaría no encontrado');
    }

    // FOR UPDATE serializa también dos cursos de Secretaría que intenten
    // enlazar simultáneamente el mismo curso de MW Panel.
    const exactMatches: MwPanelAcademicYearRow[] = await manager.query(
      `SELECT id, name, "startDate"::date AS "startDate", "endDate"::date AS "endDate"
         FROM public.academic_years
        WHERE name = $1
          AND "startDate"::date = $2::date
          AND "endDate"::date = $3::date
        ORDER BY id
        FOR UPDATE`,
      [secretariaYear.label, secretariaYear.startDate, secretariaYear.endDate],
    );

    if (exactMatches.length === 0) {
      if (secretariaYear.mwPanelAcademicYearId) {
        throw new ConflictException(
          'El curso ya apunta a otro registro de MW Panel y sus datos no coinciden exactamente',
        );
      }
      throw new NotFoundException(
        'No existe en MW Panel un curso con el mismo nombre y las mismas fechas',
      );
    }
    if (exactMatches.length > 1) {
      throw new ConflictException(
        'Hay varios cursos de MW Panel con el mismo nombre y fechas; resuelve la ambigüedad antes de enlazar',
      );
    }

    const mwPanelAcademicYear = exactMatches[0];
    if (
      secretariaYear.mwPanelAcademicYearId &&
      secretariaYear.mwPanelAcademicYearId !== mwPanelAcademicYear.id
    ) {
      throw new ConflictException(
        'El curso de Secretaría ya está enlazado a otro curso de MW Panel',
      );
    }

    const conflictingRows: Array<{ id: string; label: string }> = await manager.query(
      `SELECT id, label
         FROM secretaria.academic_years
        WHERE mwpanel_academic_year_id = $1
          AND id <> $2
        FOR UPDATE`,
      [mwPanelAcademicYear.id, secretariaYear.id],
    );
    if (conflictingRows.length > 0) {
      throw new ConflictException(
        `El curso de MW Panel ya está enlazado a “${conflictingRows[0].label}” en Secretaría`,
      );
    }

    if (secretariaYear.mwPanelAcademicYearId === mwPanelAcademicYear.id) {
      return {
        status: 'already_linked',
        changed: false,
        secretariaYear,
        mwPanelAcademicYear,
      };
    }

    const updatedRows: SecretariaAcademicYearRow[] = await manager.query(
      `UPDATE secretaria.academic_years
          SET mwpanel_academic_year_id = $2
        WHERE id = $1
          AND mwpanel_academic_year_id IS NULL
      RETURNING id, label, start_date AS "startDate", end_date AS "endDate",
                mwpanel_academic_year_id AS "mwPanelAcademicYearId"`,
      [secretariaYear.id, mwPanelAcademicYear.id],
    );
    if (!updatedRows[0]) {
      throw new ConflictException(
        'El enlace cambió durante la operación; no se ha sobrescrito',
      );
    }

    return {
      status: 'linked',
      changed: true,
      secretariaYear: updatedRows[0],
      mwPanelAcademicYear,
    };
  }
}
