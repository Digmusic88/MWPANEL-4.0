import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VoiceNotePlayer from '../VoiceNotePlayer';

const originalAudioContext = window.AudioContext;

describe('VoiceNotePlayer', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockReset();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(
      () => undefined
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
      () => undefined
    );
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: vi.fn(),
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: originalAudioContext,
      writable: true,
    });
  });

  it('difiere el análisis de onda hasta la primera reproducción y lo cancela al desmontar', async () => {
    let analysisSignal: AbortSignal | undefined;
    vi.mocked(global.fetch).mockImplementation((_input, init) => {
      analysisSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => undefined);
    });

    const { container, unmount } = render(
      <VoiceNotePlayer src='/media/nota-de-voz.webm' isOwn={false} />
    );

    expect(global.fetch).not.toHaveBeenCalled();

    const audio = container.querySelector('audio');
    expect(audio).not.toBeNull();
    fireEvent.play(audio as HTMLAudioElement);

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(analysisSignal?.aborted).toBe(false);

    unmount();
    expect(analysisSignal?.aborted).toBe(true);
  });

  it('no descarga audio autenticado antes del clic y reintenta conservando la reproducción', async () => {
    vi.mocked(global.fetch)
      .mockRejectedValueOnce(new Error('fallo de red'))
      .mockResolvedValueOnce({
        ok: true,
        blob: vi.fn().mockResolvedValue(new Blob(['audio'])),
      } as unknown as Response);

    const { unmount } = render(
      <VoiceNotePlayer src='/api/messages/voice-note' isOwn />
    );

    expect(global.fetch).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', { name: 'Reproducir nota de voz' })
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Error al cargar'
    );
    expect(global.fetch).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'Reintentar cargar la nota de voz' })
    );

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
    );

    unmount();
  });
});
