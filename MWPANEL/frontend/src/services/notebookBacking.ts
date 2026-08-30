import { planningNotebookService, NotebookSection } from './planningNotebookService';
import { academiaService } from './academiaService';

// Un "backing" abstrae de dónde salen y a dónde van los apartados/plan de una clase:
// mañana → módulo nativo subject-notebook (keyed por subjectAssignmentId);
// tarde → proxy a Secretaría (keyed por groupId). La MISMA UI edita ambos.
export interface NotebookBacking {
  // Identidad estable para el ref de autosave (distingue mañana/tarde y su entidad).
  entityKey: string;
  getSections: () => Promise<NotebookSection[]>;
  addSection: (name: string) => Promise<any>;
  patchSection: (id: string, body: { name?: string; sortOrder?: number }) => Promise<any>;
  deleteSection: (id: string) => Promise<any>;
  saveEntry: (sectionId: string, date: string, content: string, isDone: boolean) => Promise<any>;
}

export function nativeBacking(subjectAssignmentId: string): NotebookBacking {
  return {
    entityKey: `m:${subjectAssignmentId}`,
    getSections: () => planningNotebookService.getSections(subjectAssignmentId),
    addSection: (name) => planningNotebookService.addSection(subjectAssignmentId, name),
    patchSection: (id, body) => planningNotebookService.patchSection(id, body),
    deleteSection: (id) => planningNotebookService.deleteSection(id),
    saveEntry: (sectionId, date, content, isDone) =>
      planningNotebookService.saveEntry({ subjectAssignmentId, sectionId, date, content, isDone }),
  };
}

export function afternoonBacking(groupId: string): NotebookBacking {
  return {
    entityKey: `a:${groupId}`,
    getSections: () => academiaService.notebookSections(groupId),
    addSection: (name) => academiaService.notebookAddSection(groupId, name),
    patchSection: (id, body) => academiaService.notebookPatchSection(id, body),
    deleteSection: (id) => academiaService.notebookDeleteSection(id),
    saveEntry: (sectionId, date, content, isDone) =>
      academiaService.notebookSaveEntry(groupId, sectionId, date, content, isDone),
  };
}
