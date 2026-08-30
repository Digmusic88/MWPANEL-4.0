import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Spin, Button, Tooltip } from 'antd';
import {
  LeftOutlined,
  RightOutlined,
  CloseOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
  ExpandOutlined,
  DownloadOutlined,
} from '@ant-design/icons';
import apiClient from '../../services/apiClient';
import './media-gallery-modal.css';

export interface GalleryMediaItem {
  id: string;
  filename: string;
  sender: string;
  date: string;
  type: 'image' | 'video';
}

interface MediaGalleryModalProps {
  visible: boolean;
  media: GalleryMediaItem[];
  initialIndex: number;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.3;

const MediaGalleryModal: React.FC<MediaGalleryModalProps> = ({
  visible,
  media,
  initialIndex,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const dragStart = useRef({ x: 0, y: 0 });
  const posStart = useRef({ x: 0, y: 0 });
  const activePointerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const currentItem = media[currentIndex];
  const isVideo = currentItem?.type === 'video';

  // Reset state when opening or changing item
  useEffect(() => {
    if (visible) {
      setCurrentIndex(initialIndex);
      setZoom(1);
      setPosition({ x: 0, y: 0 });
    } else {
      // Pause video when modal closes
      if (videoRef.current) {
        videoRef.current.pause();
      }
    }
  }, [visible, initialIndex]);

  useEffect(() => {
    if (!visible) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      previousFocusRef.current?.focus();
    };
  }, [visible]);

  // Load media via authenticated request (images via /view, videos via /stream)
  useEffect(() => {
    if (!visible || !currentItem) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;
    let disposed = false;
    setBlobUrl(null);
    setLoading(true);
    setError(false);

    const endpoint = isVideo
      ? `/communications/attachments/${currentItem.id}/stream`
      : `/communications/attachments/${currentItem.id}/view`;

    apiClient
      .get(endpoint, { responseType: 'blob', signal: controller.signal })
      .then(res => {
        if (!disposed) {
          objectUrl = URL.createObjectURL(res.data);
          setBlobUrl(objectUrl);
        }
      })
      .catch(requestError => {
        if (!disposed && !controller.signal.aborted) {
          console.error('Error loading gallery media:', requestError);
          setError(true);
        }
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });

    return () => {
      disposed = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [visible, currentIndex, currentItem?.id, loadAttempt]);

  const navigate = useCallback(
    (direction: 'prev' | 'next') => {
      // Pause current video before navigating
      if (videoRef.current) {
        videoRef.current.pause();
      }
      setZoom(1);
      setPosition({ x: 0, y: 0 });
      setCurrentIndex(prev => {
        if (direction === 'prev') return prev > 0 ? prev - 1 : media.length - 1;
        return prev < media.length - 1 ? prev + 1 : 0;
      });
    },
    [media.length]
  );

  const handleZoom = useCallback((delta: number) => {
    setZoom(prev => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev + delta)));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  }, []);

  // Keyboard handling
  useEffect(() => {
    if (!visible) return;

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const focusable = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), video[controls], [href], [tabindex]:not([tabindex="-1"])'
          ) || []
        );
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }

      const eventTarget =
        e.target instanceof Element
          ? e.target.closest(
              'video, audio, input, textarea, select, [role="slider"], [contenteditable="true"]'
            )
          : null;
      if (eventTarget && e.key !== 'Escape') return;

      switch (e.key) {
        case 'Escape':
          onClose();
          break;
        case 'ArrowLeft':
          navigate('prev');
          break;
        case 'ArrowRight':
          navigate('next');
          break;
        case '+':
        case '=':
          if (!isVideo) handleZoom(ZOOM_STEP);
          break;
        case '-':
          if (!isVideo) handleZoom(-ZOOM_STEP);
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [visible, navigate, handleZoom, onClose, isVideo]);

  // Mouse wheel zoom (images only)
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (isVideo) return;
      e.preventDefault();
      handleZoom(e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
    },
    [handleZoom, isVideo]
  );

  // Drag to pan when zoomed (images only)
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isVideo || zoom <= 1) return;
      e.preventDefault();
      activePointerRef.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      dragStart.current = { x: e.clientX, y: e.clientY };
      posStart.current = { ...position };
    },
    [zoom, position, isVideo]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging || activePointerRef.current !== e.pointerId) return;
      setPosition({
        x: posStart.current.x + (e.clientX - dragStart.current.x),
        y: posStart.current.y + (e.clientY - dragStart.current.y),
      });
    },
    [dragging]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (
        activePointerRef.current === e.pointerId &&
        e.currentTarget.hasPointerCapture(e.pointerId)
      ) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      activePointerRef.current = null;
      setDragging(false);
    },
    []
  );

  // Download current item
  const handleDownload = useCallback(async () => {
    if (!currentItem) return;

    // If we already have a blobUrl (images), use it directly
    if (blobUrl) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = currentItem.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    // For videos or any media without blobUrl, fetch with auth and download
    try {
      const response = await apiClient.get(
        `/communications/attachments/${currentItem.id}/download`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(response.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = currentItem.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading file:', error);
    }
  }, [blobUrl, currentItem]);

  if (!visible || media.length === 0) return null;

  return (
    <div
      ref={dialogRef}
      className='media-gallery-modal'
      role='dialog'
      aria-modal='true'
      aria-label={
        currentItem ? `Visor de ${currentItem.filename}` : 'Visor multimedia'
      }
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(0, 0, 0, 0.92)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top bar */}
      <div
        className='media-gallery-modal__topbar'
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 20px',
          color: '#fff',
        }}
      >
        <span
          className='media-gallery-modal__counter'
          style={{ fontSize: 14, opacity: 0.8 }}
        >
          {currentIndex + 1} de {media.length}
          {isVideo && ' — Vídeo'}
        </span>
        <div
          className='media-gallery-modal__controls'
          style={{ display: 'flex', gap: 8 }}
        >
          {!isVideo && (
            <>
              <Tooltip title='Alejar (-)'>
                <Button
                  type='text'
                  icon={<ZoomOutOutlined />}
                  onClick={() => handleZoom(-ZOOM_STEP)}
                  style={{ color: '#fff', width: 44, height: 44 }}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label='Alejar imagen'
                />
              </Tooltip>
              <Tooltip title={`${Math.round(zoom * 100)}%`}>
                <Button
                  type='text'
                  icon={<ExpandOutlined />}
                  onClick={resetZoom}
                  style={{
                    color: '#fff',
                    minWidth: 52,
                    height: 44,
                    fontSize: 12,
                  }}
                  aria-label={`Restablecer zoom, actualmente ${Math.round(zoom * 100)}%`}
                >
                  {Math.round(zoom * 100)}%
                </Button>
              </Tooltip>
              <Tooltip title='Acercar (+)'>
                <Button
                  type='text'
                  icon={<ZoomInOutlined />}
                  onClick={() => handleZoom(ZOOM_STEP)}
                  style={{ color: '#fff', width: 44, height: 44 }}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label='Acercar imagen'
                />
              </Tooltip>
            </>
          )}
          <Tooltip title='Descargar'>
            <Button
              type='text'
              icon={<DownloadOutlined />}
              onClick={handleDownload}
              style={{ color: '#fff', width: 44, height: 44 }}
              aria-label={`Descargar ${currentItem?.filename || 'archivo'}`}
            />
          </Tooltip>
          <Tooltip title='Cerrar (Esc)'>
            <Button
              ref={closeButtonRef}
              type='text'
              icon={<CloseOutlined />}
              onClick={onClose}
              style={{ color: '#fff', fontSize: 18, width: 44, height: 44 }}
              aria-label='Cerrar visor multimedia'
            />
          </Tooltip>
        </div>
      </div>

      {/* Media area */}
      <div
        className='media-gallery-modal__stage'
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
          cursor:
            !isVideo && zoom > 1 ? (dragging ? 'grabbing' : 'grab') : 'default',
          touchAction: !isVideo && zoom > 1 ? 'none' : 'auto',
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Navigation arrows */}
        {media.length > 1 && (
          <>
            <button
              type='button'
              className='media-gallery-modal__nav media-gallery-modal__nav--previous'
              onClick={() => navigate('prev')}
              onPointerDown={event => event.stopPropagation()}
              aria-label='Multimedia anterior'
              style={{
                position: 'absolute',
                left: 16,
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 2,
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                border: 0,
                padding: 0,
                transition: 'background 0.2s',
              }}
              onMouseEnter={e =>
                (e.currentTarget.style.background = 'rgba(255,255,255,0.3)')
              }
              onMouseLeave={e =>
                (e.currentTarget.style.background = 'rgba(255,255,255,0.15)')
              }
            >
              <LeftOutlined style={{ color: '#fff', fontSize: 20 }} />
            </button>
            <button
              type='button'
              className='media-gallery-modal__nav media-gallery-modal__nav--next'
              onClick={() => navigate('next')}
              onPointerDown={event => event.stopPropagation()}
              aria-label='Multimedia siguiente'
              style={{
                position: 'absolute',
                right: 16,
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 2,
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                border: 0,
                padding: 0,
                transition: 'background 0.2s',
              }}
              onMouseEnter={e =>
                (e.currentTarget.style.background = 'rgba(255,255,255,0.3)')
              }
              onMouseLeave={e =>
                (e.currentTarget.style.background = 'rgba(255,255,255,0.15)')
              }
            >
              <RightOutlined style={{ color: '#fff', fontSize: 20 }} />
            </button>
          </>
        )}

        {/* Content: Image or Video */}
        {loading ? (
          <Spin size='large' />
        ) : error ? (
          <div style={{ color: '#fff', textAlign: 'center' }} role='alert'>
            <p style={{ fontSize: 16 }}>
              No se pudo cargar {isVideo ? 'el vídeo' : 'la imagen'}
            </p>
            <Button onClick={() => setLoadAttempt(attempt => attempt + 1)}>
              Reintentar
            </Button>
          </div>
        ) : blobUrl && isVideo ? (
          <video
            className='media-gallery-modal__media'
            ref={videoRef}
            key={currentItem.id}
            controls
            preload='auto'
            src={blobUrl}
            style={{
              maxWidth: '90vw',
              maxHeight: 'calc(100vh - 140px)',
              borderRadius: '4px',
              outline: 'none',
            }}
          />
        ) : blobUrl ? (
          <img
            className='media-gallery-modal__media'
            src={blobUrl}
            alt={currentItem?.filename}
            draggable={false}
            style={{
              maxWidth: '90vw',
              maxHeight: 'calc(100vh - 140px)',
              objectFit: 'contain',
              transform: `scale(${zoom}) translate(${position.x / zoom}px, ${position.y / zoom}px)`,
              transition: dragging ? 'none' : 'transform 0.2s ease',
              userSelect: 'none',
            }}
          />
        ) : null}
      </div>

      {/* Bottom bar */}
      {currentItem && (
        <div
          className='media-gallery-modal__footer'
          style={{
            padding: '10px 20px',
            color: '#fff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: 13,
          }}
        >
          <div style={{ opacity: 0.9 }}>
            <strong>{currentItem.filename}</strong>
          </div>
          <div style={{ opacity: 0.6 }}>
            {currentItem.sender} &middot; {currentItem.date}
          </div>
        </div>
      )}
    </div>
  );
};

export default MediaGalleryModal;
