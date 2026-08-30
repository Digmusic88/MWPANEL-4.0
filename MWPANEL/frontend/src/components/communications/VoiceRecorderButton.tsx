import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Tooltip, message as antMessage } from 'antd';
import {
  AudioOutlined,
  DeleteOutlined,
  CheckOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';

// ─── CSS animations (injected once into <head>) ───────────────────────────────

const VOICE_CSS = `
@keyframes vrPulseDot {
  0%, 100% { transform: scale(1);    opacity: 1;   }
  50%       { transform: scale(1.45); opacity: 0.65; }
}
@keyframes vrBarAnim {
  0%, 100% { height: 3px;  }
  50%       { height: 22px; }
}
@keyframes vrSlideIn {
  from { opacity: 0; transform: translateX(14px); }
  to   { opacity: 1; transform: translateX(0);    }
}
@keyframes vrMicPop {
  0%   { transform: scale(1);    }
  40%  { transform: scale(1.18); }
  100% { transform: scale(1);    }
}
.vr-mic-idle {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.15s;
}
.vr-mic-idle:hover:not(:disabled) {
  background-color: #f0faf4;
}
.vr-mic-idle:active:not(:disabled) {
  animation: vrMicPop 0.18s ease-out;
}
.vr-mic-idle:focus-visible {
  outline: 3px solid rgba(87, 145, 114, 0.34);
  outline-offset: 2px;
}
.vr-mic-idle:disabled {
  cursor: not-allowed;
}
.vr-recording-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  padding: 6px 8px;
  border-radius: 12px;
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  animation: vrSlideIn 0.22s ease-out;
  min-width: 0;
  overflow: hidden;
  min-height: 52px;
}
.vr-recording-bar .vr-cancel-button,
.vr-recording-bar .vr-send-button {
  width: 44px;
  min-width: 44px;
  height: 44px;
  padding: 0;
  border-radius: 11px;
}
.vr-pulse-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background-color: #ef4444;
  flex-shrink: 0;
  animation: vrPulseDot 0.8s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .vr-mic-idle,
  .vr-recording-bar,
  .vr-pulse-dot,
  .vr-recording-bar [style*="vrBarAnim"] {
    animation: none !important;
    transition: none !important;
  }
}
`;

let cssInjected = false;
function ensureStyles() {
  if (cssInjected || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.textContent = VOICE_CSS;
  document.head.appendChild(el);
  cssInjected = true;
}

// ─── Waveform (28 animated SVG bars) ─────────────────────────────────────────

const NUM_BARS = 28;
// Pre-compute animation delays so the bars animate out of phase naturally
const BAR_CONFIG = Array.from({ length: NUM_BARS }, (_, i) => ({
  delay: `${((i * 720) / NUM_BARS).toFixed(0)}ms`,
  duration: `${0.55 + (i % 5) * 0.07}s`,
}));

const Waveform: React.FC = React.memo(() => (
  <div
    aria-hidden='true'
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '2px',
      height: '28px',
      flex: 1,
      maxWidth: '180px',
      overflow: 'hidden',
    }}
  >
    {BAR_CONFIG.map(({ delay, duration }, i) => (
      <div
        key={i}
        style={{
          width: '3px',
          height: '3px',
          borderRadius: '2px',
          backgroundColor: '#ef4444',
          animation: `vrBarAnim ${duration} ease-in-out infinite`,
          animationDelay: delay,
          alignSelf: 'center',
          flexShrink: 0,
        }}
      />
    ))}
  </div>
));
Waveform.displayName = 'Waveform';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtDuration = (s: number) =>
  `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

function buildFile(blob: Blob, mimeType: string): File {
  const ext = mimeType.includes('ogg')
    ? 'ogg'
    : mimeType.includes('mp4')
      ? 'm4a'
      : 'webm';
  return new File([blob], `nota-de-voz-${Date.now()}.${ext}`, {
    type: mimeType,
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

export interface VoiceRecorderButtonProps {
  /** Called with the recorded File and its duration in seconds */
  onSend: (
    file: File,
    duration: number
  ) => void | boolean | Promise<void | boolean>;
  /** Notifies parent when recording starts / stops */
  onStateChange?: (isRecording: boolean) => void;
  disabled?: boolean;
}

const VoiceRecorderButton: React.FC<VoiceRecorderButtonProps> = ({
  onSend,
  onStateChange,
  disabled = false,
}) => {
  useEffect(() => {
    ensureStyles();
  }, []);

  const {
    state,
    duration,
    error,
    startRecording,
    stopAndGetBlob,
    lockRecording,
    cancelRecording,
    resetRecorder,
  } = useAudioRecorder();

  // Keep stable refs so callbacks don't need to be re-created on every render
  const durationRef = useRef(0);
  const onSendRef = useRef(onSend);
  const onStateChangeRef = useRef(onStateChange);
  const stopRef = useRef(stopAndGetBlob);
  const cancelRef = useRef(cancelRecording);
  const uploadingRef = useRef(false);
  const startingRef = useRef(false);
  const finalizingRef = useRef(false);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const [pendingRecording, setPendingRecording] = useState<{
    file: File;
    duration: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    onSendRef.current = onSend;
  }, [onSend]);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);
  useEffect(() => {
    stopRef.current = stopAndGetBlob;
  }, [stopAndGetBlob]);
  useEffect(() => {
    cancelRef.current = cancelRecording;
  }, [cancelRecording]);

  // Notify parent of state changes
  useEffect(() => {
    onStateChange?.(
      starting ||
        finalizing ||
        state === 'recording' ||
        state === 'locked' ||
        Boolean(pendingRecording)
    );
  }, [finalizing, onStateChange, pendingRecording, starting, state]);

  useEffect(() => {
    if (state === 'locked' && !finalizing) {
      requestAnimationFrame(() => cancelButtonRef.current?.focus());
    }
    if (state === 'idle') {
      finalizingRef.current = false;
      setFinalizing(false);
    }
  }, [finalizing, state]);

  // Surface hook errors as Ant notifications
  useEffect(() => {
    if (error) {
      antMessage.error(error);
      resetRecorder();
    }
  }, [error, resetRecorder]);

  // "← cancelar" hint: visible 3 s after recording starts, then fades out
  const [showHint, setShowHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
      onStateChangeRef.current?.(false);
    },
    []
  );

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    if (disabled || state !== 'idle' || pendingRecording || startingRef.current)
      return;
    startingRef.current = true;
    setStarting(true);
    try {
      const ok = await startRecording();
      if (ok) {
        lockRecording(); // auto-lock → no need to hold button
        setShowHint(true);
        hintTimer.current = setTimeout(() => setShowHint(false), 3000);
      }
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [disabled, state, pendingRecording, startRecording, lockRecording]);

  const deliverRecording = useCallback(
    async (recording: { file: File; duration: number }) => {
      if (uploadingRef.current) return;
      uploadingRef.current = true;
      setUploading(true);
      try {
        const sent = await onSendRef.current(
          recording.file,
          recording.duration
        );
        if (sent !== false) {
          setPendingRecording(null);
        } else {
          antMessage.warning(
            'No se pudo enviar. La nota de voz se conserva para reintentar.'
          );
        }
      } catch (sendError) {
        console.error('Error uploading voice note:', sendError);
        antMessage.warning(
          'No se pudo enviar. La nota de voz se conserva para reintentar.'
        );
      } finally {
        uploadingRef.current = false;
        setUploading(false);
      }
    },
    []
  );

  const handleSend = useCallback(async () => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    setFinalizing(true);
    if (hintTimer.current) {
      clearTimeout(hintTimer.current);
      hintTimer.current = null;
    }
    setShowHint(false);
    try {
      const result = await stopRef.current();
      if (result && result.blob.size > 100) {
        const recording = {
          file: buildFile(result.blob, result.mimeType),
          duration: durationRef.current,
        };
        setPendingRecording(recording);
        await deliverRecording(recording);
      }
    } finally {
      finalizingRef.current = false;
      setFinalizing(false);
    }
  }, [deliverRecording]);

  const handleCancel = useCallback(() => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    setFinalizing(true);
    if (hintTimer.current) {
      clearTimeout(hintTimer.current);
      hintTimer.current = null;
    }
    setShowHint(false);
    cancelRef.current();
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────

  const isActive = state === 'locked' || state === 'recording';

  if (pendingRecording) {
    return (
      <div
        className='vr-recording-bar'
        role='status'
        aria-live='polite'
        aria-label='Nota de voz preparada'
      >
        <Button
          ref={cancelButtonRef}
          type='text'
          danger
          icon={<DeleteOutlined />}
          onClick={() => setPendingRecording(null)}
          className='vr-cancel-button'
          disabled={uploading}
          aria-label='Descartar nota de voz'
          title='Descartar nota de voz'
        />
        <AudioOutlined
          style={{ color: '#579172', fontSize: 20, flexShrink: 0 }}
          aria-hidden='true'
        />
        <span style={{ flex: 1, minWidth: 0, color: '#475569', fontSize: 12 }}>
          {uploading
            ? 'Enviando nota de voz…'
            : `Nota de voz · ${fmtDuration(pendingRecording.duration)}`}
        </span>
        <Button
          type='primary'
          icon={<CheckOutlined />}
          onClick={() => {
            void deliverRecording(pendingRecording);
          }}
          className='vr-send-button'
          loading={uploading}
          disabled={disabled}
          style={{ backgroundColor: '#3f7559', borderColor: '#3f7559' }}
          aria-label={
            uploading
              ? 'Enviando nota de voz'
              : 'Reintentar envío de la nota de voz'
          }
          title='Reintentar envío'
        />
      </div>
    );
  }

  if (isActive) {
    return (
      <div
        className='vr-recording-bar'
        role='region'
        aria-label='Grabando nota de voz'
      >
        {/* Cancel */}
        <Button
          ref={cancelButtonRef}
          type='text'
          danger
          size='small'
          icon={<DeleteOutlined />}
          onClick={handleCancel}
          className='vr-cancel-button'
          style={{ flexShrink: 0 }}
          title='Cancelar grabación'
          aria-label='Cancelar grabación'
          disabled={finalizing}
        />

        {/* Pulse dot + timer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
          }}
        >
          <div className='vr-pulse-dot' />
          <span
            role='timer'
            aria-label={`Duración ${fmtDuration(duration)}`}
            style={{
              fontFamily: 'monospace',
              fontSize: '13px',
              fontWeight: 600,
              color: '#ef4444',
              minWidth: '36px',
              userSelect: 'none',
            }}
          >
            {fmtDuration(duration)}
          </span>
        </div>

        {/* Animated waveform */}
        <Waveform />

        {/* Swipe-to-cancel hint (fades after 3 s) */}
        <span
          style={{
            fontSize: '11px',
            color: '#6b7280',
            flexShrink: 0,
            opacity: showHint ? 1 : 0,
            transition: 'opacity 0.6s ease',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        >
          Grabando…
        </span>

        {/* Send */}
        <Button
          type='primary'
          size='small'
          icon={<CheckOutlined />}
          onClick={handleSend}
          className='vr-send-button'
          style={{
            backgroundColor: '#3f7559',
            borderColor: '#3f7559',
            flexShrink: 0,
          }}
          title='Enviar nota de voz'
          aria-label='Enviar nota de voz'
          loading={finalizing}
          disabled={finalizing}
        />
      </div>
    );
  }

  // IDLE — mic button
  return (
    <Tooltip title='Grabar nota de voz' placement='top'>
      <button
        className='vr-mic-idle'
        type='button'
        disabled={disabled || starting}
        onClick={handleStart}
        aria-label={
          starting ? 'Solicitando acceso al micrófono' : 'Grabar nota de voz'
        }
        aria-busy={starting}
      >
        {starting ? (
          <LoadingOutlined spin aria-hidden='true' />
        ) : (
          <AudioOutlined
            style={{
              fontSize: '18px',
              color: disabled ? '#d1d5db' : '#579172',
            }}
          />
        )}
      </button>
    </Tooltip>
  );
};

export default VoiceRecorderButton;
