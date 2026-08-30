import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GradebookCategory } from '../../gradebook-structure/entities/gradebook-category.entity';
import { GradebookTab } from '../../gradebook-structure/entities/gradebook-tab.entity';

export interface RollupItem {
  score: number; // 0-100
  categoryId: string | null;
  columnWeight?: number | null;
  individualWeight?: number | null;
}

/**
 * Media ponderada genérica reutilizada en los 3 niveles del rollup (Ítem→Categoría,
 * Categoría→Pestaña, Pestaña→Cuaderno): si ALGÚN hijo tiene peso explícito, media
 * ponderada (los que no tienen peso cuentan como 1); si NINGUNO lo tiene, media
 * simple — mismo comportamiento retrocompatible que `weightedByColumn`, generalizado.
 */
export function weightedAverage(children: Array<{ score: number; weight?: number | null }>): number {
  if (!children.length) return 0;
  const has = (v: number | null | undefined) => v !== null && v !== undefined;
  const anyWeight = children.some((c) => has(c.weight));
  if (!anyWeight) {
    return children.reduce((sum, c) => sum + c.score, 0) / children.length;
  }
  let weightedSum = 0;
  let totalWeight = 0;
  for (const c of children) {
    const w = has(c.weight) ? Number(c.weight) : 1;
    weightedSum += c.score * w;
    totalWeight += w;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : 0;
}

@Injectable()
export class GradebookRollupService {
  constructor(
    @InjectRepository(GradebookCategory)
    private readonly categoryRepo: Repository<GradebookCategory>,
    @InjectRepository(GradebookTab)
    private readonly tabRepo: Repository<GradebookTab>,
  ) {}

  /**
   * Calcula la puntuación 0-100 del componente CUADERNO para un alumno: Ítem→
   * Categoría→Pestaña, solo sobre pestañas de tipo 'evaluation'. Una categoría/
   * pestaña sin ítems calificados para este alumno queda excluida de la media
   * (renormaliza los pesos entre las presentes) — nunca diluye a 0.
   */
  async computeCuadernoScore(
    subjectAssignmentId: string,
    items: RollupItem[],
  ): Promise<{ score: number; itemCount: number }> {
    const gradedItems = items.filter((i) => !!i.categoryId);
    const itemCount = gradedItems.length;
    if (itemCount === 0) return { score: 0, itemCount: 0 };

    const tabs = await this.tabRepo.find({
      where: { subjectAssignmentId, type: 'evaluation' } as any,
    });
    const tabIds = tabs.map((t) => t.id);
    const categories = tabIds.length
      ? await this.categoryRepo.find({ where: tabIds.map((tabId) => ({ tabId })) as any })
      : [];
    const categoryById = new Map(categories.map((c) => [c.id, c]));

    // 1. Ítems -> Categoría (peso: individual > columna > 1, igual que weightedByColumn).
    const byCategory = new Map<string, Array<{ score: number; weight: number | null }>>();
    for (const item of gradedItems) {
      const category = categoryById.get(item.categoryId!);
      if (!category) continue; // ítem fuera de una pestaña de evaluación de esta asignación
      const weight = item.individualWeight ?? item.columnWeight ?? null;
      const bucket = byCategory.get(item.categoryId!) ?? [];
      bucket.push({ score: item.score, weight });
      byCategory.set(item.categoryId!, bucket);
    }

    // 2. Categoría -> Pestaña.
    const byTab = new Map<string, Array<{ score: number; weight: number | null }>>();
    for (const [categoryId, entries] of byCategory) {
      const category = categoryById.get(categoryId)!;
      const categoryScore = weightedAverage(entries);
      const weight = category.weight !== null && category.weight !== undefined ? Number(category.weight) : null;
      const bucket = byTab.get(category.tabId) ?? [];
      bucket.push({ score: categoryScore, weight });
      byTab.set(category.tabId, bucket);
    }

    // 3. Pestaña -> Cuaderno.
    const tabEntries = tabs
      .filter((t) => byTab.has(t.id))
      .map((t) => ({
        score: weightedAverage(byTab.get(t.id)!),
        weight: t.weight !== null && t.weight !== undefined ? Number(t.weight) : null,
      }));

    return { score: weightedAverage(tabEntries), itemCount };
  }
}
