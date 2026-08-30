import React, { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudioRecorder } from '../useAudioRecorder';

class MockMediaRecorder {
  static isTypeSupported = vi.fn(() => true);

  state: RecordingState = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;

  start() {
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({
      data: new Blob(['audio'], { type: this.mimeType }),
    } as BlobEvent);
    this.onstop?.();
  }
}

describe('useAudioRecorder', () => {
  const stopTrack = vi.fn();
  const stream = {
    getTracks: () => [{ stop: stopTrack }],
  } as unknown as MediaStream;

  beforeEach(() => {
    stopTrack.mockReset();
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: MockMediaRecorder,
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sigue operativo tras la doble ejecución de efectos de StrictMode', async () => {
    const { result } = renderHook(() => useAudioRecorder(), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });

    let started = false;
    await act(async () => {
      started = await result.current.startRecording();
    });

    expect(started).toBe(true);
    expect(result.current.state).toBe('recording');

    act(() => result.current.cancelRecording());
    expect(result.current.state).toBe('idle');
    expect(stopTrack).toHaveBeenCalled();
  });

  it('devuelve el audio grabado y no permite dos inicios simultáneos', async () => {
    let resolveStream: ((value: MediaStream) => void) | undefined;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(
      () =>
        new Promise<MediaStream>(resolve => {
          resolveStream = resolve;
        })
    );
    const { result } = renderHook(() => useAudioRecorder());

    let firstStart!: Promise<boolean>;
    await act(async () => {
      firstStart = result.current.startRecording();
      await expect(result.current.startRecording()).resolves.toBe(false);
      resolveStream?.(stream);
      await expect(firstStart).resolves.toBe(true);
    });

    let recording: Awaited<ReturnType<typeof result.current.stopAndGetBlob>> =
      null;
    await act(async () => {
      recording = await result.current.stopAndGetBlob();
    });

    expect(recording?.blob.size).toBeGreaterThan(0);
    expect(recording?.mimeType).toContain('audio/webm');
    expect(result.current.state).toBe('idle');
  });
});
