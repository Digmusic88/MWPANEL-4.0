import React from 'react';
import {
  AudioOutlined,
  BankOutlined,
  BookOutlined,
  BulbOutlined,
  CalculatorOutlined,
  CodeOutlined,
  CompassOutlined,
  CustomerServiceOutlined,
  ExperimentOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  GlobalOutlined,
  HeartOutlined,
  LaptopOutlined,
  LinkOutlined,
  PlayCircleOutlined,
  ReadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  SkinOutlined,
  SoundOutlined,
  TrophyOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import type { LessonResource } from '../../types/lessons';

export type SubjectFamily =
  | 'science'
  | 'environment'
  | 'language'
  | 'math'
  | 'humanities'
  | 'technology'
  | 'music'
  | 'arts'
  | 'physical'
  | 'values'
  | 'economics'
  | 'wellbeing'
  | 'early-years'
  | 'general';

export interface SubjectTheme {
  family: SubjectFamily;
  label: string;
  accent: string;
  accentDark: string;
  soft: string;
  glow: string;
  icon: React.ReactNode;
  motif: 'orbit' | 'leaf' | 'lines' | 'grid' | 'wave' | 'notes' | 'shapes' | 'track' | 'rays';
}

const normalize = (value?: string | null) => (value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('es')
  .trim();

const theme = (
  family: SubjectFamily,
  label: string,
  accent: string,
  accentDark: string,
  soft: string,
  glow: string,
  icon: React.ReactNode,
  motif: SubjectTheme['motif'],
): SubjectTheme => ({ family, label, accent, accentDark, soft, glow, icon, motif });

/**
 * Familias visuales estables para todas las asignaturas del catálogo. La
 * clasificación se basa en el nombre y tiene un fallback determinista, de modo
 * que una asignatura nueva nunca aparece sin identidad visual.
 */
export function getSubjectTheme(subjectName?: string | null): SubjectTheme {
  const name = normalize(subjectName);

  if (/educacion fisica/.test(name)) {
    return theme('physical', 'Educación física', '#C07A32', '#85501D', '#FBF2E7', '#F1D6B7', <TrophyOutlined />, 'track');
  }
  if (/biologia|fisica y quimica|^fisica$|^quimica$/.test(name)) {
    return theme('science', 'Ciencias', '#2D8A68', '#185843', '#E8F6EF', '#BDE9D4', <ExperimentOutlined />, 'orbit');
  }
  if (/conocimiento del medio|descubrimiento|entorno/.test(name)) {
    return theme('environment', 'Entorno', '#3F846B', '#285E4B', '#EAF5EE', '#C9E8D6', <CompassOutlined />, 'leaf');
  }
  if (/matematic/.test(name)) {
    return theme('math', 'Matemáticas', '#3F6FB6', '#294D84', '#EBF2FC', '#C9DCF7', <CalculatorOutlined />, 'grid');
  }
  if (/lengua castellana|literatura|latin/.test(name)) {
    return theme('language', 'Lengua y literatura', '#9A5D74', '#6D3C50', '#F8EDF2', '#EDCEDB', <ReadOutlined />, 'lines');
  }
  if (/ingles|frances|lengua extranjera/.test(name)) {
    return theme('language', 'Idiomas', '#4D76A8', '#304E77', '#EDF3FA', '#D2E1F3', <GlobalOutlined />, 'lines');
  }
  if (/geografia|historia/.test(name)) {
    return theme('humanities', 'Humanidades', '#A46C3E', '#734722', '#F8F0E8', '#ECD5BD', <BankOutlined />, 'rays');
  }
  if (/tecnologia|digitalizacion/.test(name)) {
    return theme('technology', 'Tecnología', '#48758D', '#2B5064', '#EAF2F6', '#C8DEE8', <LaptopOutlined />, 'grid');
  }
  if (/musica|violin/.test(name)) {
    return theme('music', 'Música', '#785FA2', '#513D72', '#F1EDF8', '#DDD2EF', /violin/.test(name) ? <SoundOutlined /> : <CustomerServiceOutlined />, 'notes');
  }
  if (/artistica|plastica|visual|audiovisual|expresion artistica/.test(name)) {
    return theme('arts', 'Arte', '#C36558', '#8B4037', '#FAEFED', '#F1D1CC', <SkinOutlined />, 'shapes');
  }
  if (/valores|civic|etic/.test(name)) {
    return theme('values', 'Valores', '#547B70', '#36564D', '#ECF4F1', '#CFE3DD', <SafetyCertificateOutlined />, 'rays');
  }
  if (/economia|emprendimiento/.test(name)) {
    return theme('economics', 'Economía', '#98712B', '#684B16', '#F8F2E5', '#EAD8AF', <RocketOutlined />, 'rays');
  }
  if (/orientacion|crecimiento en armonia/.test(name)) {
    return theme('wellbeing', 'Bienestar', '#A05F72', '#713D4C', '#F8EEF1', '#EACFD7', <HeartOutlined />, 'leaf');
  }
  if (/comunicacion y representacion/.test(name)) {
    return theme('early-years', 'Comunicación', '#B16957', '#7D4436', '#F9EFEB', '#EED3CA', <BulbOutlined />, 'shapes');
  }

  return theme('general', 'Asignatura', '#5E7D70', '#3F5C50', '#EDF4F0', '#D3E3DB', <BookOutlined />, 'lines');
}

export function SubjectArtwork({
  subjectName,
  compact = false,
}: {
  subjectName?: string;
  compact?: boolean;
}) {
  const subjectTheme = getSubjectTheme(subjectName);
  return (
    <div
      className={`lesson-subject-art lesson-subject-art--${subjectTheme.motif}${compact ? ' lesson-subject-art--compact' : ''}`}
      style={{
        '--subject-accent': subjectTheme.accent,
        '--subject-accent-dark': subjectTheme.accentDark,
        '--subject-soft': subjectTheme.soft,
        '--subject-glow': subjectTheme.glow,
      } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="lesson-subject-art__halo" />
      <span className="lesson-subject-art__line lesson-subject-art__line--one" />
      <span className="lesson-subject-art__line lesson-subject-art__line--two" />
      <span className="lesson-subject-art__dot lesson-subject-art__dot--one" />
      <span className="lesson-subject-art__dot lesson-subject-art__dot--two" />
      <span className="lesson-subject-art__icon">{subjectTheme.icon}</span>
    </div>
  );
}

export type ResourceVisualKind =
  | 'video'
  | 'audio'
  | 'pdf'
  | 'image'
  | 'word'
  | 'sheet'
  | 'slides'
  | 'text'
  | 'youtube'
  | 'link'
  | 'interactive'
  | 'file';

export interface ResourceVisual {
  kind: ResourceVisualKind;
  label: string;
  accent: string;
  soft: string;
  icon: React.ReactNode;
}

export function getResourceVisual(resource: Pick<LessonResource, 'type' | 'mimeType' | 'originalFileName'>): ResourceVisual {
  const mime = normalize(resource.mimeType);
  const filename = normalize(resource.originalFileName);

  if (resource.type === 'YOUTUBE_LINK') return { kind: 'youtube', label: 'Vídeo', accent: '#C94E4E', soft: '#FCEEEE', icon: <PlayCircleOutlined /> };
  if (resource.type === 'WEB_LINK') return { kind: 'link', label: 'Enlace web', accent: '#357A72', soft: '#EAF5F2', icon: <LinkOutlined /> };
  if (resource.type === 'INTERNAL_DOC') return { kind: 'text', label: 'Lectura', accent: '#5E6F9D', soft: '#EFF1F8', icon: <FileTextOutlined /> };
  if (resource.type === 'TSX_ARTIFACT') return { kind: 'interactive', label: 'Interactivo', accent: '#5B718F', soft: '#EDF2F7', icon: <CodeOutlined /> };
  if (resource.type === 'PRESENTATION') return { kind: 'slides', label: 'Presentación', accent: '#C66B3D', soft: '#FBF0E9', icon: <FilePptOutlined /> };
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|avi|wmv|mkv)$/.test(filename)) return { kind: 'video', label: 'Vídeo', accent: '#5B5DA8', soft: '#EEEEF8', icon: <VideoCameraOutlined /> };
  if (mime.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|flac)$/.test(filename)) return { kind: 'audio', label: 'Audio', accent: '#8B5B9E', soft: '#F3EDF6', icon: <AudioOutlined /> };
  if (mime === 'application/pdf' || filename.endsWith('.pdf')) return { kind: 'pdf', label: 'PDF', accent: '#B94D4D', soft: '#FBEDED', icon: <FilePdfOutlined /> };
  if (mime.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg)$/.test(filename)) return { kind: 'image', label: 'Imagen', accent: '#4C866B', soft: '#ECF6F0', icon: <FileImageOutlined /> };
  if (/wordprocessingml|msword/.test(mime) || /\.(doc|docx)$/.test(filename)) return { kind: 'word', label: 'Documento', accent: '#3F6EAF', soft: '#ECF2FA', icon: <FileWordOutlined /> };
  if (/spreadsheet|excel|csv/.test(mime) || /\.(xls|xlsx|csv)$/.test(filename)) return { kind: 'sheet', label: 'Hoja de cálculo', accent: '#3C8060', soft: '#EAF4EF', icon: <FileExcelOutlined /> };
  if (/presentation|powerpoint/.test(mime) || /\.(ppt|pptx)$/.test(filename)) return { kind: 'slides', label: 'Presentación', accent: '#C66B3D', soft: '#FBF0E9', icon: <FilePptOutlined /> };
  if (mime.startsWith('text/') || /\.(txt|rtf)$/.test(filename)) return { kind: 'text', label: 'Texto', accent: '#5E6F9D', soft: '#EFF1F8', icon: <FileTextOutlined /> };
  return { kind: 'file', label: 'Archivo', accent: '#607584', soft: '#EEF2F4', icon: <FileOutlined /> };
}

export function ResourceArtwork({ resource }: { resource: LessonResource }) {
  const visual = getResourceVisual(resource);
  return (
    <div
      className={`lesson-resource-art lesson-resource-art--${visual.kind}`}
      style={{ '--resource-accent': visual.accent, '--resource-soft': visual.soft } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="lesson-resource-art__page" />
      <span className="lesson-resource-art__icon">{visual.icon}</span>
      {visual.kind === 'audio' && <span className="lesson-resource-art__wave" />}
      {(visual.kind === 'video' || visual.kind === 'youtube') && <span className="lesson-resource-art__play"><PlayCircleOutlined /></span>}
      <span className="lesson-resource-art__label">{visual.label}</span>
    </div>
  );
}
