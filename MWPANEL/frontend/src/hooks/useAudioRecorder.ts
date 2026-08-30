/**
 * @archivo: useAudioRecorder.ts
 * @módulo: Hooks
 * @función: Hook para grabación de audio con MediaRecorder API
 */

import { useState, useRef, useCallback, useEffect } from 'react';

export type RecorderState = 'idle' | 'recording' | 'locked' | 'error';

interface UseAudioRecorderReturn {
  state: RecorderState;
  duration: number;
  error: string | null;
  startRecording: () => Promise<boolean>;
  stopAndGetBlob: () => Promise<{ blob: Blob; mimeType: string } | null>;
  lockRecording: () => void;
  cancelRecording: () => void;
  resetRecorder: () => void;
}

// MIME preferido según soporte del navegador
function getSupportedMimeType(): string {
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  for (const type of types) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export function useAudioRecorder(): UseAudioRecorderReturn {
  const [state, setState] = useState<RecorderState>('idle');
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const resolveStopRef = useRef<
    ((result: { blob: Blob; mimeType: string } | null) => void) | null
  >(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const mountedRef = useRef(true);
  const startPendingRef = useRef(false);
  const stopPendingRef = useRef(false);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    releaseWakeLock();
  }, [releaseWakeLock]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (
      startPendingRef.current ||
      stopPendingRef.current ||
      (mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive')
    ) {
      return false;
    }
    startPendingRef.current = true;
    let requestedStream: MediaStream | null = null;
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      requestedStream = stream;
      if (!mountedRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      streamRef.current = stream;

      const mimeType = getSupportedMimeType();
      const options = mimeType ? { mimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const finalMime = mediaRecorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanup();
        if (mediaRecorderRef.current === mediaRecorder) {
          mediaRecorderRef.current = null;
        }
        stopPendingRef.current = false;
        if (resolveStopRef.current) {
          resolveStopRef.current(
            blob.size > 0 ? { blob, mimeType: finalMime } : null
          );
          resolveStopRef.current = null;
        }
        if (mountedRef.current) {
          setState('idle');
        }
      };

      mediaRecorder.start(200);
      startTimeRef.current = Date.now();
      setDuration(0);
      setState('recording');

      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);

      // Mantener pantalla encendida durante la grabación (Wake Lock API)
      if ('wakeLock' in navigator) {
        try {
          const wakeLock = (await (navigator as any).wakeLock.request(
            'screen'
          )) as WakeLockSentinel;
          if (
            !mountedRef.current ||
            mediaRecorderRef.current !== mediaRecorder ||
            mediaRecorder.state === 'inactive'
          ) {
            void wakeLock.release().catch(() => {});
          } else {
            wakeLockRef.current = wakeLock;
          }
        } catch {
          // Wake Lock no disponible en este contexto (no HTTPS o sin soporte) — no es crítico
        }
      }

      return (
        mountedRef.current &&
        mediaRecorderRef.current === mediaRecorder &&
        mediaRecorder.state !== 'inactive'
      );
    } catch (err: unknown) {
      requestedStream?.getTracks().forEach(track => track.stop());
      cleanup();
      if (!mountedRef.current) return false;
      const e = err as { name?: string };
      if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
        setError(
          'Permiso de micrófono denegado. Actívalo en la configuración del navegador.'
        );
      } else if (e.name === 'NotFoundError') {
        setError('No se encontró ningún micrófono.');
      } else {
        setError('No se pudo acceder al micrófono.');
      }
      setState('error');
      return false;
    } finally {
      startPendingRef.current = false;
    }
  }, [cleanup]);

  const stopAndGetBlob = useCallback((): Promise<{
    blob: Blob;
    mimeType: string;
  } | null> => {
    return new Promise(resolve => {
      const mr = mediaRecorderRef.current;

      if (stopPendingRef.current) {
        resolve(null);
        return;
      }

      // MediaRecorder ya está inactivo (el navegador detuvo el stream por su cuenta)
      // Intentar recuperar los datos grabados hasta ahora
      if (!mr || mr.state === 'inactive') {
        cleanup();
        setState('idle');
        if (chunksRef.current.length > 0) {
          const mimeType =
            mr && mr.mimeType
              ? mr.mimeType
              : getSupportedMimeType() || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: mimeType });
          chunksRef.current = [];
          resolve(blob.size > 0 ? { blob, mimeType } : null);
        } else {
          resolve(null);
        }
        return;
      }

      resolveStopRef.current = resolve;
      stopPendingRef.current = true;
      try {
        mr.stop();
      } catch {
        stopPendingRef.current = false;
        resolveStopRef.current = null;
        cleanup();
        setState('idle');
        resolve(null);
      }
    });
  }, [cleanup]);

  const lockRecording = useCallback(() => {
    setState('locked');
  }, []);

  const cancelRecording = useCallback(() => {
    const mr = mediaRecorderRef.current;
    let waitingForStop = false;
    if (mr && mr.state !== 'inactive') {
      // Ignorar el resultado del stop
      resolveStopRef.current = () => {};
      stopPendingRef.current = true;
      try {
        mr.stop();
        waitingForStop = true;
      } catch {
        stopPendingRef.current = false;
      }
    }
    cleanup();
    chunksRef.current = [];
    if (!waitingForStop) {
      mediaRecorderRef.current = null;
      stopPendingRef.current = false;
      setState('idle');
    }
    setDuration(0);
  }, [cleanup]);

  const resetRecorder = useCallback(() => {
    startPendingRef.current = false;
    stopPendingRef.current = false;
    cleanup();
    setState('idle');
    setDuration(0);
    setError(null);
    chunksRef.current = [];
    mediaRecorderRef.current = null;
  }, [cleanup]);

  useEffect(() => {
    // React StrictMode mounts, cleans up and mounts effects again in development.
    // Restore the flag on every setup so that check does not disable recording.
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startPendingRef.current = false;
      stopPendingRef.current = false;
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // El navegador puede haber detenido ya el grabador durante el desmontaje.
          }
        }
      }
      resolveStopRef.current?.(null);
      resolveStopRef.current = null;
      chunksRef.current = [];
      cleanup();
    };
  }, [cleanup]);

  return {
    state,
    duration,
    error,
    startRecording,
    stopAndGetBlob,
    lockRecording,
    cancelRecording,
    resetRecorder,
  };
}
