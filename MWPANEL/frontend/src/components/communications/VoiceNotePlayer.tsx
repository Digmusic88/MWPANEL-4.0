/**
 * VoiceNotePlayer — reproductor compacto de notas de voz.
 *
 * Los adjuntos servidos por `/api/` se descargan con el JWT, solo tras pulsar
 * reproducir, y se convierten en un Object URL. El análisis de forma de onda
 * también se difiere hasta la primera reproducción para evitar decodificar
 * todas las notas visibles de un hilo.
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import './voice-note-player.css';

interface VoiceNotePlayerProps {
  src: string;
  isOwn: boolean;
}

const BARS = 32;

function formatTime(secs: number): string {
  if (!secs || !Number.isFinite(secs)) return '0:00';
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60)
    .toString()
    .padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'AbortError'
  );
}

/** Extrae amplitudes reales usando Web Audio API. */
async function extractWaveform(
  source: string,
  bars: number,
  signal: AbortSignal
): Promise<number[]> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx || signal.aborted) return [];

  let audioContext: AudioContext | null = null;

  try {
    const response = await fetch(source, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const arrayBuffer = await response.arrayBuffer();
    if (signal.aborted) return [];

    audioContext = new AudioCtx();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    if (signal.aborted) return [];

    const channelData = audioBuffer.getChannelData(0);
    const samplesPerBar = Math.max(1, Math.floor(channelData.length / bars));
    const heights: number[] = [];

    for (let index = 0; index < bars; index += 1) {
      const start = index * samplesPerBar;
      const end = Math.min(channelData.length, start + samplesPerBar);
      let sum = 0;

      for (let sample = start; sample < end; sample += 1) {
        sum += Math.abs(channelData[sample] ?? 0);
      }

      heights.push(end > start ? sum / (end - start) : 0);
    }

    const max = Math.max(...heights, 0.001);
    return heights.map(height => Math.max(0.08, Math.min(1, height / max)));
  } finally {
    if (audioContext) {
      await audioContext.close().catch(() => undefined);
    }
  }
}

const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({ src, isOwn }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const audioRequestRef = useRef(0);
  const audioFetchAbortRef = useRef<AbortController | null>(null);
  const authenticatedLoadPromiseRef = useRef<Promise<boolean> | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const playAfterLoadRef = useRef(false);
  const waveformRequestRef = useRef(0);
  const waveformAbortRef = useRef<AbortController | null>(null);
  const waveformAttemptedRef = useRef(false);
  const isDraggingRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loading, setLoading] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [waveformHeights, setWaveformHeights] = useState<number[] | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const { accessToken } = useAuthStore();
  const errorId = useId();
  const isBackendSource = src.startsWith('/api/');
  const displayProgress =
    dragProgress !== null
      ? dragProgress
      : duration > 0
        ? Math.max(0, Math.min(1, currentTime / duration))
        : 0;

  // Reinicio completo al cambiar de fuente. Los recursos autenticados no se
  // descargan aquí: esperan a que la persona pulse reproducir.
  useEffect(() => {
    const audio = audioRef.current;
    const requestId = ++audioRequestRef.current;

    audioFetchAbortRef.current?.abort();
    audioFetchAbortRef.current = null;
    authenticatedLoadPromiseRef.current = null;
    playAfterLoadRef.current = false;
    waveformAbortRef.current?.abort();
    waveformAbortRef.current = null;
    waveformRequestRef.current += 1;
    waveformAttemptedRef.current = false;
    isDraggingRef.current = false;

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setDragProgress(null);
    setBlobUrl(null);
    setPlaybackError(null);
    setWaveformHeights(null);
    setLoading(false);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    if (!isBackendSource && audio && src) {
      audio.src = src;
      audio.load();
    }

    return () => {
      if (audioRequestRef.current === requestId) audioRequestRef.current += 1;
      audioFetchAbortRef.current?.abort();
      audioFetchAbortRef.current = null;
      authenticatedLoadPromiseRef.current = null;
      playAfterLoadRef.current = false;
      waveformAbortRef.current?.abort();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [accessToken, isBackendSource, src]);

  const loadAuthenticatedAudio = useCallback((): Promise<boolean> => {
    if (!isBackendSource) return Promise.resolve(true);
    if (objectUrlRef.current) return Promise.resolve(true);
    if (authenticatedLoadPromiseRef.current) {
      return authenticatedLoadPromiseRef.current;
    }

    const requestId = audioRequestRef.current;
    const abortController = new AbortController();
    audioFetchAbortRef.current?.abort();
    audioFetchAbortRef.current = abortController;
    setLoading(true);
    setPlaybackError(null);

    const loadPromise = (async () => {
      try {
        const headers: HeadersInit = {};
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

        const response = await fetch(src, {
          headers,
          signal: abortController.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const blob = await response.blob();
        if (
          abortController.signal.aborted ||
          audioRequestRef.current !== requestId
        ) {
          return false;
        }

        const objectUrl = URL.createObjectURL(blob);
        if (
          abortController.signal.aborted ||
          audioRequestRef.current !== requestId
        ) {
          URL.revokeObjectURL(objectUrl);
          return false;
        }

        objectUrlRef.current = objectUrl;
        setBlobUrl(objectUrl);

        if (audioRef.current) {
          audioRef.current.src = objectUrl;
          audioRef.current.load();
        }

        return true;
      } catch (error) {
        if (!isAbortError(error) && audioRequestRef.current === requestId) {
          playAfterLoadRef.current = false;
          setPlaybackError('No se pudo cargar la nota de voz.');
        }
        return false;
      } finally {
        if (
          !abortController.signal.aborted &&
          audioRequestRef.current === requestId
        ) {
          setLoading(false);
        }
      }
    })();

    authenticatedLoadPromiseRef.current = loadPromise;
    void loadPromise.then(() => {
      if (authenticatedLoadPromiseRef.current === loadPromise) {
        authenticatedLoadPromiseRef.current = null;
      }
      if (audioFetchAbortRef.current === abortController) {
        audioFetchAbortRef.current = null;
      }
    });

    return loadPromise;
  }, [accessToken, isBackendSource, src]);

  // El decode se inicia una sola vez, al reproducirse realmente la nota.
  const requestWaveform = useCallback((source: string) => {
    if (!source || waveformAttemptedRef.current) return;

    waveformAttemptedRef.current = true;
    waveformAbortRef.current?.abort();

    const abortController = new AbortController();
    const requestId = ++waveformRequestRef.current;
    waveformAbortRef.current = abortController;

    void extractWaveform(source, BARS, abortController.signal)
      .then(heights => {
        if (
          !abortController.signal.aborted &&
          waveformRequestRef.current === requestId &&
          heights.length === BARS
        ) {
          setWaveformHeights(heights);
        }
      })
      .catch(error => {
        // La onda es una mejora visual: si falla o CORS la bloquea, se mantiene
        // la barra de progreso sin convertirlo en un error de reproducción.
        if (
          !isAbortError(error) &&
          !abortController.signal.aborted &&
          waveformRequestRef.current === requestId
        ) {
          setWaveformHeights(null);
        }
      });
  }, []);

  const playAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    setPlaybackError(null);
    setLoading(true);
    void audio.play().catch(error => {
      if (!isAbortError(error)) {
        setPlaybackError('No se pudo reproducir la nota de voz.');
      }
      setLoading(false);
    });
  }, []);

  const loadAndPlayAuthenticatedAudio = useCallback(() => {
    const requestId = audioRequestRef.current;
    playAfterLoadRef.current = true;

    void loadAuthenticatedAudio().then(loaded => {
      if (
        !loaded ||
        audioRequestRef.current !== requestId ||
        !playAfterLoadRef.current
      ) {
        return;
      }

      playAfterLoadRef.current = false;
      playAudio();
    });
  }, [loadAuthenticatedAudio, playAudio]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isBackendSource && !objectUrlRef.current) {
      if (authenticatedLoadPromiseRef.current) return;
      loadAndPlayAuthenticatedAudio();
      return;
    }

    if (playbackError) audio.load();
    if (audio.paused) playAudio();
    else audio.pause();
  }, [
    isBackendSource,
    loadAndPlayAuthenticatedAudio,
    playAudio,
    playbackError,
  ]);

  const handleDurationChange = useCallback(() => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
  }, []);

  const handlePlay = useCallback(() => {
    const audio = audioRef.current;
    setIsPlaying(true);
    setLoading(false);
    setPlaybackError(null);
    requestWaveform(
      audio?.currentSrc || blobUrl || (!isBackendSource ? src : '')
    );
  }, [blobUrl, isBackendSource, requestWaveform, src]);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    if (audioRef.current) audioRef.current.currentTime = 0;
  }, []);

  const handleMediaError = useCallback(() => {
    // Durante un cambio de src el elemento puede emitir un error del recurso
    // anterior; solo se expone si todavía tiene una fuente activa.
    if (!audioRef.current?.currentSrc) return;
    setIsPlaying(false);
    setLoading(false);
    setPlaybackError('No se pudo reproducir la nota de voz.');
  }, []);

  const seekToRatio = useCallback(
    (clientX: number) => {
      const rect = waveRef.current?.getBoundingClientRect();
      if (!rect || !duration) return;

      const ratio = Math.max(
        0,
        Math.min(1, (clientX - rect.left) / rect.width)
      );
      const newTime = ratio * duration;
      if (audioRef.current) audioRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      setDragProgress(ratio);
    },
    [duration]
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    event.preventDefault();
    isDraggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    seekToRatio(event.clientX);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    event.preventDefault();
    seekToRatio(event.clientX);
  };

  const finishPointerSeek = (event: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false;
    setDragProgress(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleWaveKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!duration || !audio) return;

    const step = event.shiftKey ? 10 : 5;
    let nextTime = currentTime;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') nextTime += step;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown')
      nextTime -= step;
    else if (event.key === 'Home') nextTime = 0;
    else if (event.key === 'End') nextTime = duration;
    else return;

    event.preventDefault();
    nextTime = Math.max(0, Math.min(duration, nextTime));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const displayTime =
    duration <= 0
      ? '0:00'
      : isPlaying || currentTime > 0
        ? formatTime(currentTime)
        : formatTime(duration);
  const isInitialBackendLoad = isBackendSource && !blobUrl && loading;
  const buttonLabel = isInitialBackendLoad
    ? 'Cargando nota de voz'
    : playbackError
      ? 'Reintentar cargar la nota de voz'
      : isPlaying
        ? 'Pausar nota de voz'
        : 'Reproducir nota de voz';

  return (
    <div
      className={`voice-note-player ${isOwn ? 'voice-note-player--own' : 'voice-note-player--received'}`}
      aria-busy={loading}
    >
      <audio
        ref={audioRef}
        preload='metadata'
        onTimeUpdate={() => {
          if (audioRef.current && !isDraggingRef.current) {
            setCurrentTime(audioRef.current.currentTime);
          }
        }}
        onDurationChange={handleDurationChange}
        onLoadedMetadata={handleDurationChange}
        onPlay={handlePlay}
        onPlaying={() => setLoading(false)}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onError={handleMediaError}
      />

      <button
        type='button'
        className='voice-note-player__play'
        onClick={togglePlay}
        aria-disabled={isInitialBackendLoad}
        aria-label={buttonLabel}
        aria-describedby={playbackError ? errorId : undefined}
      >
        {loading ? (
          <span className='voice-note-player__spinner' aria-hidden='true' />
        ) : playbackError ? (
          <svg
            aria-hidden='true'
            focusable='false'
            width='18'
            height='18'
            viewBox='0 0 18 18'
            fill='none'
          >
            <path
              d='M14.4 6.1A6.1 6.1 0 1 0 15 10'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
            />
            <path
              d='M14.5 2.8v3.8h-3.8'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
            />
          </svg>
        ) : isPlaying ? (
          <svg
            aria-hidden='true'
            focusable='false'
            width='16'
            height='16'
            viewBox='0 0 16 16'
            fill='currentColor'
          >
            <rect x='3' y='2' width='4' height='12' rx='1.5' />
            <rect x='9' y='2' width='4' height='12' rx='1.5' />
          </svg>
        ) : (
          <svg
            aria-hidden='true'
            focusable='false'
            className='voice-note-player__play-icon'
            width='16'
            height='16'
            viewBox='0 0 16 16'
            fill='currentColor'
          >
            <path d='M4 2.5 13 8l-9 5.5v-11Z' />
          </svg>
        )}
      </button>

      <div className='voice-note-player__content'>
        <div
          ref={waveRef}
          className='voice-note-player__waveform'
          role='slider'
          tabIndex={duration > 0 ? 0 : -1}
          aria-label='Posición de la nota de voz'
          aria-valuemin={0}
          aria-valuemax={Math.max(0, Math.round(duration))}
          aria-valuenow={Math.max(0, Math.round(currentTime))}
          aria-valuetext={`${formatTime(currentTime)} de ${formatTime(duration)}`}
          aria-disabled={duration <= 0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerSeek}
          onPointerCancel={finishPointerSeek}
          onKeyDown={handleWaveKeyDown}
        >
          {waveformHeights ? (
            waveformHeights.map((height, index) => {
              const played = index / BARS <= displayProgress;
              return (
                <span
                  key={index}
                  aria-hidden='true'
                  className={`voice-note-player__bar${played ? ' voice-note-player__bar--played' : ''}`}
                  style={
                    {
                      '--voice-bar-height': `${Math.round(height * 100)}%`,
                    } as React.CSSProperties
                  }
                />
              );
            })
          ) : (
            <span className='voice-note-player__track' aria-hidden='true'>
              <span
                className='voice-note-player__progress'
                style={{ width: `${displayProgress * 100}%` }}
              />
            </span>
          )}

          {dragProgress !== null && duration > 0 && (
            <span
              aria-hidden='true'
              className='voice-note-player__scrubber'
              style={{ left: `calc(${dragProgress * 100}% - 1px)` }}
            />
          )}
        </div>

        {playbackError ? (
          <span id={errorId} className='voice-note-player__error' role='alert'>
            Error al cargar. Pulsa para reintentar.
          </span>
        ) : (
          <span className='voice-note-player__time'>{displayTime}</span>
        )}
      </div>
    </div>
  );
};

export default VoiceNotePlayer;
