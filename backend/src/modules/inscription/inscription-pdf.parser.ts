import { PDFDocument, PDFRadioGroup, PDFTextField } from 'pdf-lib';
import { LEGACY_FIELD_RECTS, LEGACY_TEMPLATE, LegacyFieldRect } from './inscription-pdf.layout';

export type InscriptionPdfMode = 'acroform' | 'flattened';
export type InscriptionPdfErrorCode =
  | 'PDF_INVALID'
  | 'PDF_NO_TEXT'
  | 'PDF_INCOMPATIBLE'
  | 'PDF_NO_DATA'
  | 'WEB_INTAKE_PDF';

export class InscriptionPdfError extends Error {
  constructor(
    public readonly code: InscriptionPdfErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'InscriptionPdfError';
  }
}

export interface ParsedInscriptionPdf {
  fields: Record<string, string>;
  group4: string | null;
  mode: InscriptionPdfMode;
}

interface PositionedText {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ExtractedPage {
  width: number;
  height: number;
  rotation: number;
  text: string;
  items: PositionedText[];
}

const knownLegacyFields = new Set(Object.keys(LEGACY_FIELD_RECTS));

const normalizeText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

const hasImportedData = (fields: Record<string, string>): boolean =>
  Object.values(fields).some((value) => value.trim().length > 0);

function isRecognizedAcroForm(fieldNames: string[]): boolean {
  const knownCount = fieldNames.filter((name) => knownLegacyFields.has(name)).length;
  const sentinelCount = LEGACY_TEMPLATE.acroFormSentinels.filter((name) => fieldNames.includes(name)).length;
  return knownCount >= 40 && sentinelCount >= 4;
}

async function readAcroForm(buffer: Buffer): Promise<ParsedInscriptionPdf | null> {
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const all = doc.getForm().getFields();
  if (!isRecognizedAcroForm(all.map((field) => field.getName()))) return null;

  const fields: Record<string, string> = {};
  let group4: string | null = null;
  for (const field of all) {
    const name = field.getName();
    if (field instanceof PDFTextField && knownLegacyFields.has(name)) {
      fields[name] = (field.getText() || '').trim();
    } else if (field instanceof PDFRadioGroup) {
      const selected = field.getSelected() || null;
      if (name === 'Group4') group4 = selected;
    }
  }
  return { fields, group4, mode: 'acroform' };
}

/**
 * The backend is compiled as CommonJS while PDF.js 4 is ESM-only.  Keeping the
 * import native prevents TypeScript from rewriting it to require(), which
 * cannot load pdf.mjs on the Node 20 production image.
 */
async function loadPdfJs(): Promise<any> {
  const nativeImport = new Function('specifier', 'return import(specifier)') as (
    specifier: string,
  ) => Promise<any>;
  return nativeImport('pdfjs-dist/legacy/build/pdf.mjs');
}

async function extractPositionedText(buffer: Buffer): Promise<ExtractedPage[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  let document: any;
  try {
    document = await loadingTask.promise;
    if (document.numPages > 10) {
      throw new InscriptionPdfError('PDF_INCOMPATIBLE', 'El PDF tiene demasiadas páginas para una inscripción.');
    }

    const pages: ExtractedPage[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: PositionedText[] = content.items
        .filter((item: any) => typeof item?.str === 'string' && item.str.trim())
        .map((item: any) => ({
          text: item.str.trim(),
          x: Number(item.transform?.[4] || 0),
          y: Number(item.transform?.[5] || 0),
          width: Math.abs(Number(item.width || 0)),
          height: Math.abs(Number(item.height || item.transform?.[3] || 0)),
        }));
      pages.push({
        width: viewport.width,
        height: viewport.height,
        rotation: ((Number(page.rotate || 0) % 360) + 360) % 360,
        text: normalizeText(items.map((item) => item.text).join(' ')),
        items,
      });
      page.cleanup();
    }
    return pages;
  } finally {
    if (document) await document.destroy();
    else await loadingTask.destroy();
  }
}

function isWebIntakePdf(pages: ExtractedPage[]): boolean {
  const text = pages.map((page) => page.text).join(' ');
  return (
    text.includes('FICHA DE PREINSCRIPCION') ||
    text.includes('PREINSCRIPCION - MUNDO WORLD SCHOOL') ||
    (text.includes('MUNDO WORLD SCHOOL') && text.includes('HIJO/A 1:'))
  );
}

function hasLegacyTemplateMarkers(pages: ExtractedPage[]): boolean {
  if (pages.length !== LEGACY_TEMPLATE.pages) return false;

  const firstPageMarkers = LEGACY_TEMPLATE.textMarkersByPage[0];
  const firstPageMatches = firstPageMarkers.filter((marker) => pages[0].text.includes(marker)).length;
  if (firstPageMatches < 4) return false;

  let sectionMatches = 0;
  for (let pageIndex = 1; pageIndex < LEGACY_TEMPLATE.textMarkersByPage.length; pageIndex += 1) {
    const markers = LEGACY_TEMPLATE.textMarkersByPage[pageIndex];
    if (markers.some((marker) => pages[pageIndex].text.includes(marker))) sectionMatches += 1;
  }
  return sectionMatches >= 2;
}

function hasCompatibleLegacyLayout(pages: ExtractedPage[]): boolean {
  const compatiblePages = pages.every((page) => {
    if (page.rotation !== 0) return false;
    const widthScale = page.width / LEGACY_TEMPLATE.pageSize.width;
    const heightScale = page.height / LEGACY_TEMPLATE.pageSize.height;
    return (
      Number.isFinite(widthScale) &&
      Number.isFinite(heightScale) &&
      Math.abs(widthScale - 1) <= 0.02 &&
      Math.abs(heightScale - 1) <= 0.02 &&
      Math.abs(widthScale - heightScale) <= 0.01
    );
  });
  if (!compatiblePages) return false;

  // A4 and rotation alone are insufficient: a converter can translate the
  // content while leaving the page box untouched.  These four static headings
  // fingerprint the original geometry so field coordinates are only trusted
  // when the rendered template is still aligned (pdf-lib and pdftocairo differ
  // by less than half a point on the real documents).
  const anchorTolerance = 1.25;
  return LEGACY_TEMPLATE.layoutAnchors.every((anchor) => {
    const page = pages[anchor.page];
    if (!page?.text.includes(anchor.text)) return false;
    return page.items.some((item) => {
      const itemText = normalizeText(item.text);
      const matchesAnchorStart =
        itemText.length >= 4 &&
        (anchor.text.startsWith(itemText) || itemText.startsWith(anchor.text));
      return (
        matchesAnchorStart &&
        Math.abs(item.x - anchor.x) <= anchorTolerance &&
        Math.abs(item.y - anchor.y) <= anchorTolerance
      );
    });
  });
}

function textInsideRect(page: ExtractedPage, rect: LegacyFieldRect): string {
  const [, sourceX, sourceY, sourceWidth, sourceHeight] = rect;
  // getTextContent() reports absolute PDF user-space coordinates, not viewport
  // coordinates.  In particular, a CropBox changes viewport.width/height while
  // leaving every text transform untouched, so scaling by the viewport would
  // move otherwise valid values into adjacent labels.
  const x = sourceX;
  const y = sourceY;
  const width = sourceWidth;
  const height = sourceHeight;
  const tolerance = 1.5;

  const matches = page.items.filter((item) => {
    const itemCenterY = item.y + item.height / 2;
    const overlap = Math.min(item.x + item.width, x + width) - Math.max(item.x, x);
    const requiredOverlap = Math.min(2, Math.max(item.width * 0.15, 0.25));
    return itemCenterY >= y - tolerance && itemCenterY <= y + height + tolerance && overlap >= requiredOverlap;
  });

  matches.sort((left, right) => {
    const lineDifference = right.y - left.y;
    return Math.abs(lineDifference) > 2 ? lineDifference : left.x - right.x;
  });

  const lines: Array<{ y: number; parts: PositionedText[] }> = [];
  for (const item of matches) {
    const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 2);
    if (line) line.parts.push(item);
    else lines.push({ y: item.y, parts: [item] });
  }
  return lines
    .sort((left, right) => right.y - left.y)
    .map((line) => line.parts.sort((left, right) => left.x - right.x).map((item) => item.text).join(' '))
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function readFlattenedFields(pages: ExtractedPage[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [name, rect] of Object.entries(LEGACY_FIELD_RECTS)) {
    const page = pages[rect[0]];
    fields[name] = page ? textInsideRect(page, rect) : '';
  }
  return fields;
}

export async function parseInscriptionPdf(buffer: Buffer): Promise<ParsedInscriptionPdf> {
  if (!buffer?.length) {
    throw new InscriptionPdfError('PDF_INVALID', 'El archivo PDF está vacío o dañado.');
  }

  let acroForm: ParsedInscriptionPdf | null = null;
  let pdfLibAcceptedFile = false;
  try {
    acroForm = await readAcroForm(buffer);
    pdfLibAcceptedFile = true;
    if (acroForm && hasImportedData(acroForm.fields)) return acroForm;
  } catch {
    // PDF.js below provides the definitive validation and clearer error class.
  }

  let pages: ExtractedPage[];
  try {
    pages = await extractPositionedText(buffer);
  } catch (error) {
    if (error instanceof InscriptionPdfError) throw error;
    throw new InscriptionPdfError(
      'PDF_INVALID',
      pdfLibAcceptedFile
        ? 'No se pudo interpretar el contenido del PDF.'
        : 'El archivo no es un PDF válido o está dañado.',
    );
  }

  if (isWebIntakePdf(pages)) {
    throw new InscriptionPdfError(
      'WEB_INTAKE_PDF',
      'Esta ficha procede de la pasarela web y ya llega a Secretaría con sus datos completos. Revísala desde el aviso de inscripciones web; no la importes como PDF porque puede contener varios alumnos o servicios.',
    );
  }

  if (hasLegacyTemplateMarkers(pages)) {
    if (!hasCompatibleLegacyLayout(pages)) {
      throw new InscriptionPdfError(
        'PDF_INCOMPATIBLE',
        'La plantilla digital está girada o tiene un tamaño de página incompatible. Guárdala en orientación vertical sin cambiar su formato.',
      );
    }
    const fields = readFlattenedFields(pages);
    if (!hasImportedData(fields)) {
      throw new InscriptionPdfError(
        'PDF_NO_DATA',
        'La plantilla es compatible, pero no contiene datos rellenados que se puedan importar.',
      );
    }
    return { fields, group4: null, mode: 'flattened' };
  }

  const digitalText = pages.map((page) => page.text).join(' ').trim();
  if (digitalText.length < 20) {
    throw new InscriptionPdfError(
      'PDF_NO_TEXT',
      'El PDF no contiene texto digital legible. Si es un escaneo, sube la plantilla digital original o un PDF con OCR.',
    );
  }

  if (acroForm) {
    throw new InscriptionPdfError(
      'PDF_NO_DATA',
      'La plantilla es compatible, pero no contiene datos rellenados que se puedan importar.',
    );
  }
  throw new InscriptionPdfError(
    'PDF_INCOMPATIBLE',
    'El PDF contiene texto digital, pero no corresponde a la plantilla de inscripción compatible.',
  );
}
