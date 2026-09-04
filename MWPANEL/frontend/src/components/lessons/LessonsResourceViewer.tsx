import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { Alert, Button, Card, Modal, Space, Spin, Tabs, Tag, Typography, message } from 'antd';
import {
  AudioOutlined,
  DownloadOutlined,
  EditOutlined,
  LinkOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import TsxArtifactViewer from './TsxArtifactViewer';
import type { LessonResource, LessonsResourcePreviewProps } from '../../types/lessons';
import lessonsApi, { lessonsUtils } from '../../services/lessonsApi';
import { getResourceVisual } from './lessonLibraryVisuals';
import './lesson-library.css';
import LessonQuizPanel, { QuizPlaybackTelemetry } from './LessonQuizPanel';

const { Paragraph, Text, Title } = Typography;

const LessonsResourceViewer: React.FC<LessonsResourcePreviewProps> = ({
  resource,
  visible,
  onClose,
  onEdit,
  onShare,
  taskId,
}) => {
  const visual = useMemo(() => getResourceVisual(resource), [resource]);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [playbackLoading, setPlaybackLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [mediaStartedSignal, setMediaStartedSignal] = useState(0);
  const [mediaPlaying, setMediaPlaying] = useState(false);
  const [youtubeStarted, setYoutubeStarted] = useState(false);
  const lastMediaTime = useRef(0);
  const telemetry = useRef<QuizPlaybackTelemetry>({
    mediaWatchedSeconds: 0,
    mediaDurationSeconds: 0,
    pauseCount: 0,
    seekForwardSeconds: 0,
    focusLossCount: 0,
    maxPlaybackRate: 1,
  });

  useEffect(() => {
    if (!visible || !mediaPlaying) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) telemetry.current.mediaWatchedSeconds += 1;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [visible, mediaPlaying]);

  const markMediaStarted = () => {
    setMediaPlaying(true);
    setMediaStartedSignal((value) => value || Date.now());
  };

  useEffect(() => {
    let cancelled = false;
    setPlaybackUrl(null);
    setPlaybackError(null);

    if (!visible || !resource.driveFileId) return () => { cancelled = true; };
    setPlaybackLoading(true);
    lessonsApi.resource.getPlaybackUrl(resource.id)
      .then((result) => {
        if (!cancelled) setPlaybackUrl(result.url);
      })
      .catch((error) => {
        if (!cancelled) setPlaybackError(error?.response?.data?.message || 'No se pudo preparar la vista previa');
      })
      .finally(() => {
        if (!cancelled) setPlaybackLoading(false);
      });

    return () => { cancelled = true; };
  }, [resource.id, resource.driveFileId, visible]);

  const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString('es-ES', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  const handleOpenExternal = () => {
    const external = resource.youtubeUrl || resource.webUrl;
    if (external) window.open(external, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = () => {
    if (!playbackUrl) return;
    const anchor = document.createElement('a');
    anchor.href = `${playbackUrl}&download=1`;
    anchor.download = resource.originalFileName || resource.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleShare = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/lessons/resource/${resource.id}`);
    message.success('Enlace copiado');
    onShare?.(resource);
  };

  const driveFallback = (
    <div className="py-12 text-center">
      <div className="mb-4 text-5xl" style={{ color: visual.accent }}>{visual.icon}</div>
      <Title level={4}>Este formato se abre en el visor documental</Title>
      <Paragraph type="secondary">El archivo permanece almacenado en el espacio del centro.</Paragraph>
      <Button type="primary" icon={<DownloadOutlined />} onClick={handleDownload} disabled={!playbackUrl}>
        Descargar y abrir
      </Button>
    </div>
  );

  const renderDrivePreview = () => {
    if (playbackLoading) return <div className="lesson-viewer-loading"><Spin size="large" tip="Preparando material…" /></div>;
    if (playbackError) return <Alert type="error" showIcon message="No se puede mostrar el archivo" description={playbackError} />;
    if (!playbackUrl) return driveFallback;

    if (visual.kind === 'video') {
      return (
        <div className="lesson-viewer-stage">
          <video
            controls
            playsInline
            preload="metadata"
            src={playbackUrl}
            aria-label={`Reproductor de ${resource.name}`}
            onPlay={markMediaStarted}
            onPause={(event) => { setMediaPlaying(false); if (!event.currentTarget.ended) telemetry.current.pauseCount += 1; }}
            onEnded={() => setMediaPlaying(false)}
            onLoadedMetadata={(event) => { telemetry.current.mediaDurationSeconds = Math.round(event.currentTarget.duration || 0); }}
            onRateChange={(event) => { telemetry.current.maxPlaybackRate = Math.max(telemetry.current.maxPlaybackRate, event.currentTarget.playbackRate); }}
            onSeeking={(event) => { const jump = event.currentTarget.currentTime - lastMediaTime.current; if (jump > 2) telemetry.current.seekForwardSeconds += Math.round(jump); }}
            onTimeUpdate={(event) => { lastMediaTime.current = event.currentTarget.currentTime; }}
          >
            Tu navegador no puede reproducir este vídeo.
          </video>
        </div>
      );
    }
    if (visual.kind === 'audio') {
      return (
        <div className="lesson-viewer-stage lesson-viewer-stage--audio">
          <div className="lesson-viewer-audio-icon"><AudioOutlined /></div>
          <Title level={3} style={{ color: 'white', marginBottom: 6 }}>{resource.name}</Title>
          <Paragraph style={{ color: 'rgba(255,255,255,.7)', marginBottom: 24 }}>Pulsa reproducir y escucha el material sin salir de Mundo World.</Paragraph>
          <audio controls preload="metadata" src={playbackUrl} aria-label={`Reproductor de ${resource.name}`} onPlay={markMediaStarted} onPause={() => setMediaPlaying(false)} onEnded={() => setMediaPlaying(false)} onLoadedMetadata={(event) => { telemetry.current.mediaDurationSeconds = Math.round(event.currentTarget.duration || 0); }}>
            Tu navegador no puede reproducir este audio.
          </audio>
        </div>
      );
    }
    if (visual.kind === 'pdf') {
      return <div className="lesson-viewer-stage lesson-viewer-stage--pdf"><iframe src={playbackUrl} title={`PDF: ${resource.name}`} /></div>;
    }
    if (visual.kind === 'image') {
      return <div className="lesson-viewer-stage lesson-viewer-stage--image"><img src={playbackUrl} alt={resource.description || resource.name} /></div>;
    }
    return driveFallback;
  };

  const renderPreview = () => {
    if (resource.type === 'TSX_ARTIFACT') return <TsxArtifactViewer resource={resource} editing={false} />;
    if (resource.type === 'YOUTUBE_LINK' && resource.youtubeVideoId) {
      return (
        <div className="lesson-viewer-stage aspect-video">
          {!youtubeStarted ? <div className="grid h-full min-h-[280px] place-items-center bg-slate-950 px-5 text-center text-white"><div><Title level={3} style={{ color: 'white' }}>Vídeo y cuestionario</Title><Paragraph style={{ color: 'rgba(255,255,255,.75)' }}>Al reproducir se iniciará el registro de tiempo de esta actividad.</Paragraph><Button type="primary" size="large" onClick={() => { setYoutubeStarted(true); markMediaStarted(); }}>Reproducir vídeo</Button></div></div> : <iframe
            src={`https://www.youtube-nocookie.com/embed/${resource.youtubeVideoId}?autoplay=1`}
            title={resource.name}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />}
        </div>
      );
    }
    if (resource.type === 'WEB_LINK') {
      return (
        <Card className="border-0 bg-emerald-50/60 py-12 text-center">
          <div className="mb-4 text-5xl" style={{ color: visual.accent }}>{visual.icon}</div>
          <Title level={3}>{resource.webTitle || resource.name}</Title>
          <Paragraph type="secondary">{resource.webDescription || 'Este material está disponible en una página externa.'}</Paragraph>
          <Button size="large" type="primary" icon={<LinkOutlined />} onClick={handleOpenExternal}>Visitar página</Button>
        </Card>
      );
    }
    if (resource.type === 'INTERNAL_DOC') {
      return (
        <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white px-5 py-8 shadow-sm sm:px-10">
          <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(resource.htmlContent || '') }} />
        </article>
      );
    }
    if (resource.driveFileId) return renderDrivePreview();
    return <Alert type="info" showIcon message="Vista previa no disponible" description="Puedes abrir el material con la opción externa." />;
  };

  const information = (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card size="small" title="Sobre este material">
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-400">Formato</dt><dd className="mt-1 font-medium text-slate-700">{visual.label}</dd></div>
          <div><dt className="text-slate-400">Añadido</dt><dd className="mt-1 font-medium text-slate-700">{formatDate(resource.createdAt)}</dd></div>
          {resource.originalFileName && <div><dt className="text-slate-400">Archivo</dt><dd className="mt-1 break-all font-medium text-slate-700">{resource.originalFileName}</dd></div>}
          {resource.fileSize && <div><dt className="text-slate-400">Tamaño</dt><dd className="mt-1 font-medium text-slate-700">{lessonsUtils.formatFileSize(resource.fileSize)}</dd></div>}
          {resource.context?.subjectName && <div><dt className="text-slate-400">Asignatura</dt><dd className="mt-1 font-medium text-slate-700">{resource.context.subjectName}</dd></div>}
          {resource.context?.folderName && <div><dt className="text-slate-400">Lección</dt><dd className="mt-1 font-medium text-slate-700">{resource.context.folderName}</dd></div>}
        </dl>
      </Card>
      {!!resource.tags?.length && <Space wrap>{resource.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}</Space>}
    </div>
  );

  const footer = [
    <Button key="close" onClick={onClose}>Cerrar</Button>,
    playbackUrl && <Button key="download" icon={<DownloadOutlined />} onClick={handleDownload}>Descargar</Button>,
    onShare && <Button key="share" icon={<ShareAltOutlined />} onClick={handleShare}>Compartir</Button>,
    onEdit && <Button key="edit" type="primary" icon={<EditOutlined />} onClick={() => onEdit(resource)}>Editar</Button>,
  ].filter(Boolean) as React.ReactNode[];

  return (
    <Modal
      title={(
        <div className="lesson-viewer-header" style={{ '--resource-accent': visual.accent, '--resource-soft': visual.soft } as React.CSSProperties}>
          <div className="lesson-viewer-header__icon" aria-hidden="true">{visual.icon}</div>
          <div className="min-w-0">
            <h2 className="m-0 truncate text-lg text-slate-800">{resource.name}</h2>
            <div className="lesson-viewer-header__tags mt-1 flex gap-1.5">
              <Tag bordered={false} style={{ margin: 0, color: visual.accent, background: visual.soft }}>{visual.label}</Tag>
              {resource.context?.subjectName && <Tag bordered={false}>{resource.context.subjectName}</Tag>}
            </div>
          </div>
        </div>
      )}
      open={visible}
      onCancel={onClose}
      width={resource.type === 'TSX_ARTIFACT' ? 1240 : 1080}
      footer={footer}
      destroyOnClose
      className="lesson-viewer-modal"
      centered
    >
      <div className="lesson-viewer-body" style={{ '--resource-accent': visual.accent, '--resource-soft': visual.soft } as React.CSSProperties}>
        <div className="lesson-viewer-meta">
          {resource.context?.classGroupName && <span>{resource.context.classGroupName}</span>}
          {resource.context?.folderName && <span>{resource.context.folderName}</span>}
          <span>{formatDate(resource.createdAt)}</span>
        </div>
        <Tabs
          defaultActiveKey="preview"
          items={[
            { key: 'preview', label: 'Ver material', children: <>{renderPreview()}<LessonQuizPanel resourceId={resource.id} taskId={taskId} mediaStartedSignal={mediaStartedSignal} getPlaybackTelemetry={() => telemetry.current} /></> },
            { key: 'information', label: 'Información', children: information },
          ]}
        />
        {resource.description && <div className="lesson-viewer-description"><Text strong>Sobre este material</Text><Paragraph className="mb-0 mt-1">{resource.description}</Paragraph></div>}
      </div>
    </Modal>
  );
};

export default LessonsResourceViewer;
