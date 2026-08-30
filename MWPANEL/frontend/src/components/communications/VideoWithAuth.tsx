import React, { useEffect, useState } from 'react';
import { Spin } from 'antd';
import { PlayCircleOutlined } from '@ant-design/icons';
import apiClient from '../../services/apiClient';
import {
  isCancelledMediaRequest,
  useDeferredMediaLoad,
  visuallyHiddenStyle,
} from './useDeferredMediaLoad';

interface VideoWithAuthProps {
  attachmentId: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}

type PreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

const createVideoThumbnail = (
  video: HTMLVideoElement,
  signal: AbortSignal
): Promise<Blob | null> =>
  new Promise(resolve => {
    let settled = false;
    let capturing = false;
    let seekFallback: ReturnType<typeof setTimeout> | undefined;
    let loadFallback: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (seekFallback) clearTimeout(seekFallback);
      if (loadFallback) clearTimeout(loadFallback);
      signal.removeEventListener('abort', handleAbort);
      video.removeEventListener('loadeddata', handleLoadedData);
      video.removeEventListener('seeked', captureFrame);
      video.removeEventListener('error', handleError);
    };

    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(blob);
    };

    function handleAbort() {
      finish(null);
    }

    function handleError() {
      finish(null);
    }

    function captureFrame() {
      if (settled || capturing) return;
      if (signal.aborted) {
        finish(null);
        return;
      }
      if (!video.videoWidth || !video.videoHeight) {
        finish(null);
        return;
      }

      capturing = true;
      if (seekFallback) clearTimeout(seekFallback);
      if (loadFallback) clearTimeout(loadFallback);

      const maxWidth = 960;
      const maxHeight = 540;
      const scale = Math.min(
        1,
        maxWidth / video.videoWidth,
        maxHeight / video.videoHeight
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        finish(null);
        return;
      }

      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        blob => finish(signal.aborted ? null : blob),
        'image/jpeg',
        0.76
      );
    }

    function handleLoadedData() {
      if (signal.aborted) {
        finish(null);
        return;
      }

      const seekTarget =
        Number.isFinite(video.duration) && video.duration > 0.1
          ? Math.min(0.1, video.duration / 2)
          : 0;
      if (seekTarget === 0) {
        captureFrame();
        return;
      }

      try {
        video.currentTime = seekTarget;
        seekFallback = setTimeout(captureFrame, 1000);
      } catch {
        captureFrame();
      }
    }

    signal.addEventListener('abort', handleAbort, { once: true });
    video.addEventListener('loadeddata', handleLoadedData, { once: true });
    video.addEventListener('seeked', captureFrame, { once: true });
    video.addEventListener('error', handleError, { once: true });
    loadFallback = setTimeout(captureFrame, 6000);
  });

/**
 * Builds a lightweight authenticated video thumbnail only when visible.
 * The full blob is never requested for off-screen messages, and both the
 * request and every temporary object URL are cleaned up on unmount.
 */
const VideoWithAuth: React.FC<VideoWithAuthProps> = ({
  attachmentId,
  style,
  onClick,
}) => {
  const { targetRef, shouldLoad } = useDeferredMediaLoad<HTMLElement>();
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewStatus>('idle');

  useEffect(() => {
    if (!shouldLoad) return;

    const controller = new AbortController();
    let sourceUrl: string | null = null;
    let previewUrl: string | null = null;
    let video: HTMLVideoElement | null = null;
    let disposed = false;

    const loadThumbnail = async () => {
      setThumbnailUrl(null);
      setStatus('loading');
      try {
        const response = await apiClient.get(
          `/communications/attachments/${attachmentId}/stream`,
          { responseType: 'blob', signal: controller.signal }
        );
        if (disposed) return;

        sourceUrl = URL.createObjectURL(response.data as Blob);
        video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.src = sourceUrl;

        const thumbnail = await createVideoThumbnail(video, controller.signal);
        if (disposed) return;

        if (thumbnail) {
          previewUrl = URL.createObjectURL(thumbnail);
          setThumbnailUrl(previewUrl);
          setStatus('ready');
        } else {
          setStatus('error');
        }
      } catch (error) {
        if (!disposed && !isCancelledMediaRequest(error, controller.signal)) {
          console.error('Error loading video preview:', error);
          setStatus('error');
        }
      } finally {
        if (video) {
          video.pause();
          video.removeAttribute('src');
          video.load();
        }
        if (sourceUrl) {
          URL.revokeObjectURL(sourceUrl);
          sourceUrl = null;
        }
      }
    };

    void loadThumbnail();
    return () => {
      disposed = true;
      controller.abort();
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        video = null;
      }
      if (sourceUrl) {
        URL.revokeObjectURL(sourceUrl);
        sourceUrl = null;
      }
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
    };
  }, [attachmentId, shouldLoad]);

  const hasPreview = status === 'ready' && thumbnailUrl;
  const content = (
    <>
      {hasPreview ? (
        <img
          src={thumbnailUrl}
          alt=''
          aria-hidden='true'
          style={{
            display: 'block',
            maxWidth: '100%',
            maxHeight: style?.maxHeight || '300px',
            borderRadius: '8px',
          }}
        />
      ) : (
        <div
          className='flex items-center justify-center'
          aria-hidden='true'
          style={{ minHeight: '120px', color: 'rgba(255,255,255,0.92)' }}
        >
          {status === 'loading' && <Spin />}
        </div>
      )}

      <div
        aria-hidden='true'
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(0, 0, 0, 0.28)',
          borderRadius: '8px',
          pointerEvents: 'none',
        }}
      >
        {status !== 'loading' && (
          <div className='flex flex-col items-center justify-center gap-1'>
            <PlayCircleOutlined style={{ fontSize: 48, color: 'white' }} />
            {status === 'error' && (
              <span
                style={{
                  fontSize: 12,
                  padding: '0 12px',
                  color: 'white',
                  textAlign: 'center',
                }}
              >
                Vista previa no disponible
              </span>
            )}
          </div>
        )}
      </div>

      {status === 'error' && (
        <span role='status' style={visuallyHiddenStyle}>
          No se pudo cargar la vista previa del vídeo. El archivo se puede abrir
          igualmente.
        </span>
      )}
    </>
  );
  const rootStyle: React.CSSProperties = {
    position: 'relative',
    display: 'block',
    width: '100%',
    minHeight: '120px',
    maxWidth: '100%',
    padding: 0,
    overflow: 'hidden',
    border: 0,
    borderRadius: '8px',
    backgroundColor: '#111827',
    cursor: onClick ? 'pointer' : 'inherit',
    textAlign: 'left',
    ...style,
  };

  if (onClick) {
    return (
      <button
        ref={targetRef as React.RefObject<HTMLButtonElement>}
        type='button'
        aria-label='Abrir vídeo'
        style={rootStyle}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return (
    <div ref={targetRef as React.RefObject<HTMLDivElement>} style={rootStyle}>
      {content}
    </div>
  );
};

export default VideoWithAuth;
