import { describe, expect, it } from 'vitest';
import { getResourceVisual, getSubjectTheme } from './lessonLibraryVisuals';
import { LessonResourceType } from '../../types/lessons';

describe('lesson library visuals', () => {
  it.each([
    ['Conocimiento del Medio Natural, Social y Cultural', 'environment'],
    ['Lengua Castellana y Literatura', 'language'],
    ['Matemáticas B', 'math'],
    ['Tecnología y Digitalización', 'technology'],
    ['Violín - Grupo 4', 'music'],
    ['Biología y Geología', 'science'],
    ['Educación Física', 'physical'],
    ['Geografía e Historia', 'humanities'],
    ['Economía y Emprendimiento', 'economics'],
    ['Educación en Valores Cívicos y Éticos', 'values'],
  ])('assigns %s to the %s visual family', (subject, family) => {
    expect(getSubjectTheme(subject).family).toBe(family);
  });

  it('keeps a stable visual fallback for newly created subjects', () => {
    expect(getSubjectTheme('Una asignatura futura').family).toBe('general');
  });

  it('keeps the fallback when a legacy subject name is null', () => {
    expect(getSubjectTheme(null).family).toBe('general');
  });

  it.each([
    ['video/mp4', 'clase.mp4', 'video'],
    ['audio/mpeg', 'audicion.mp3', 'audio'],
    ['application/pdf', 'tema.pdf', 'pdf'],
    ['image/png', 'mapa.png', 'image'],
    ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'tema.pptx', 'slides'],
  ])('recognises %s as %s', (mimeType, originalFileName, expected) => {
    expect(getResourceVisual({ type: LessonResourceType.FILE, mimeType, originalFileName }).kind).toBe(expected);
  });

  it('classifies links when MIME and filename are null', () => {
    expect(getResourceVisual({
      type: LessonResourceType.WEB_LINK,
      mimeType: null,
      originalFileName: null,
    } as any).kind).toBe('link');
  });
});
