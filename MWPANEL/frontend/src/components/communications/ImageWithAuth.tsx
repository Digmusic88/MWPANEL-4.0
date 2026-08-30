import React, { useEffect, useState } from 'react';
import { Spin } from 'antd';
import { PictureOutlined } from '@ant-design/icons';
import apiClient from '../../services/apiClient';
import {
  isCancelledMediaRequest,
  useDeferredMediaLoad,
  visuallyHiddenStyle,
} from './useDeferredMediaLoad';

interface ImageWithAuthProps {
  attachmentId: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}

type PreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Loads an authenticated image only once its preview enters the viewport.
 * Pending requests are aborted and generated object URLs are always released.
 */
const ImageWithAuth: React.FC<ImageWithAuthProps> = ({
  attachmentId,
  alt,
  className,
  style,
  onClick,
}) => {
  const { targetRef, shouldLoad } = useDeferredMediaLoad<HTMLElement>();
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewStatus>('idle');

  useEffect(() => {
    if (!shouldLoad) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;
    let disposed = false;

    const loadImage = async () => {
      setImageSrc(null);
      setStatus('loading');
      try {
        const response = await apiClient.get(
          `/communications/attachments/${attachmentId}/view`,
          { responseType: 'blob', signal: controller.signal }
        );
        if (disposed) return;

        objectUrl = URL.createObjectURL(response.data as Blob);
        setImageSrc(objectUrl);
        setStatus('ready');
      } catch (error) {
        if (!disposed && !isCancelledMediaRequest(error, controller.signal)) {
          console.error('Error loading image preview:', error);
          setStatus('error');
        }
      }
    };

    void loadImage();
    return () => {
      disposed = true;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };
  }, [attachmentId, shouldLoad]);

  const content =
    status === 'ready' && imageSrc ? (
      <img src={imageSrc} alt={alt} className={className} style={style} />
    ) : (
      <div
        className='flex items-center justify-center'
        aria-hidden='true'
        style={{
          minHeight: '100px',
          backgroundColor: '#f3f4f6',
          borderRadius: '8px',
          color: '#4b5563',
          ...style,
        }}
      >
        {status === 'loading' ? (
          <Spin />
        ) : status === 'error' ? (
          <div className='flex flex-col items-center justify-center gap-1'>
            <PictureOutlined style={{ fontSize: 28 }} />
            <span
              style={{ fontSize: 12, padding: '0 12px', textAlign: 'center' }}
            >
              Vista previa no disponible
            </span>
          </div>
        ) : (
          <PictureOutlined style={{ fontSize: 28 }} />
        )}
      </div>
    );

  const commonStyle: React.CSSProperties = {
    display: 'block',
    minHeight: status === 'ready' ? undefined : '100px',
    maxWidth: '100%',
  };
  const statusMessage =
    status === 'error' ? (
      <span role='status' style={visuallyHiddenStyle}>
        No se pudo cargar la vista previa de {alt}. El archivo se puede abrir
        igualmente.
      </span>
    ) : null;

  if (onClick) {
    return (
      <button
        ref={targetRef as React.RefObject<HTMLButtonElement>}
        type='button'
        onClick={onClick}
        aria-label={`Abrir imagen ${alt}`}
        style={{
          ...commonStyle,
          padding: 0,
          border: 0,
          background: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        {content}
        {statusMessage}
      </button>
    );
  }

  return (
    <div ref={targetRef as React.RefObject<HTMLDivElement>} style={commonStyle}>
      {content}
      {statusMessage}
    </div>
  );
};

export default ImageWithAuth;
