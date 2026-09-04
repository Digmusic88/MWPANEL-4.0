import { LESSON_ALLOWED_MIME_TYPES } from './lesson-file-types';

describe('LESSON_ALLOWED_MIME_TYPES', () => {
  it.each([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'audio/mpeg',
    'audio/x-m4a',
    'video/mp4',
    'video/quicktime',
  ])('admite el formato educativo %s', (mimeType) => {
    expect(LESSON_ALLOWED_MIME_TYPES.has(mimeType)).toBe(true);
  });

  it.each([
    'application/x-msdownload',
    'application/x-sh',
    'text/javascript',
    'image/svg+xml',
  ])('rechaza el formato activo o ejecutable %s', (mimeType) => {
    expect(LESSON_ALLOWED_MIME_TYPES.has(mimeType)).toBe(false);
  });
});
