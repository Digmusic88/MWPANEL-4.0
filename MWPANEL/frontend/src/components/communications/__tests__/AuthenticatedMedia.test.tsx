import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../../../services/apiClient';
import ImageWithAuth from '../ImageWithAuth';
import VideoWithAuth from '../VideoWithAuth';

vi.mock('../../../services/apiClient', () => ({
  default: {
    get: vi.fn(),
  },
}));

interface ObserverRecord {
  callback: IntersectionObserverCallback;
  instance: IntersectionObserver;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

const observers: ObserverRecord[] = [];

const installIntersectionObserverMock = () => {
  const MockIntersectionObserver = vi.fn(
    (callback: IntersectionObserverCallback) => {
      const observe = vi.fn();
      const disconnect = vi.fn();
      const instance = {
        root: null,
        rootMargin: '0px',
        thresholds: [0.01],
        observe,
        unobserve: vi.fn(),
        disconnect,
        takeRecords: vi.fn(() => []),
      } as unknown as IntersectionObserver;

      observers.push({ callback, instance, observe, disconnect });
      return instance;
    }
  );

  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: MockIntersectionObserver,
  });
};

const intersect = (record = observers.at(-1)) => {
  if (!record) throw new Error('No se ha creado ningún IntersectionObserver');

  const target = record.observe.mock.calls[0]?.[0] as Element | undefined;
  if (!target) throw new Error('El componente no ha observado ningún elemento');

  act(() => {
    record.callback(
      [
        {
          isIntersecting: true,
          intersectionRatio: 1,
          target,
        } as IntersectionObserverEntry,
      ],
      record.instance
    );
  });
};

const getRequestSignal = (callIndex: number): AbortSignal => {
  const config = vi.mocked(apiClient.get).mock.calls[callIndex]?.[1];
  const signal = config?.signal;
  if (!signal) throw new Error('La petición no incluye AbortSignal');
  return signal as unknown as AbortSignal;
};

describe('medios autenticados con carga diferida', () => {
  beforeEach(() => {
    observers.length = 0;
    installIntersectionObserverMock();
    vi.mocked(apiClient.get).mockReset();

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });

    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
      () => undefined
    );
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(
      () => undefined
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('no solicita una imagen antes de intersectar y libera su URL al desmontar', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      data: new Blob(['image'], { type: 'image/jpeg' }),
    });
    vi.mocked(URL.createObjectURL).mockReturnValue('blob:image-preview');

    const { unmount } = render(
      <ImageWithAuth attachmentId='image-1' alt='Foto de la actividad' />
    );

    expect(observers).toHaveLength(1);
    expect(observers[0].observe).toHaveBeenCalledTimes(1);
    expect(apiClient.get).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    intersect(observers[0]);

    await waitFor(() =>
      expect(apiClient.get).toHaveBeenCalledWith(
        '/communications/attachments/image-1/view',
        expect.objectContaining({
          responseType: 'blob',
          signal: expect.any(AbortSignal),
        })
      )
    );
    expect(
      await screen.findByRole('img', { name: 'Foto de la actividad' })
    ).toHaveAttribute('src', 'blob:image-preview');
    expect(observers[0].disconnect).toHaveBeenCalledTimes(1);

    unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:image-preview');
  });

  it('aborta la imagen anterior y carga el nuevo adjunto al cambiar attachmentId', async () => {
    vi.mocked(apiClient.get).mockImplementation(
      () => new Promise(() => undefined)
    );

    const { rerender, unmount } = render(
      <ImageWithAuth attachmentId='image-old' alt='Imagen anterior' />
    );
    intersect();

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(1));
    const firstSignal = getRequestSignal(0);
    expect(firstSignal.aborted).toBe(false);

    rerender(<ImageWithAuth attachmentId='image-new' alt='Imagen nueva' />);

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    expect(firstSignal.aborted).toBe(true);
    expect(apiClient.get).toHaveBeenLastCalledWith(
      '/communications/attachments/image-new/view',
      expect.objectContaining({
        responseType: 'blob',
        signal: expect.any(AbortSignal),
      })
    );

    const secondSignal = getRequestSignal(1);
    expect(secondSignal.aborted).toBe(false);
    unmount();
    expect(secondSignal.aborted).toBe(true);
  });

  it('no solicita un vídeo antes de intersectar y cancela la petición al desmontar', async () => {
    vi.mocked(apiClient.get).mockImplementation(
      () => new Promise(() => undefined)
    );

    const { unmount } = render(<VideoWithAuth attachmentId='video-1' />);

    expect(observers).toHaveLength(1);
    expect(observers[0].observe).toHaveBeenCalledTimes(1);
    expect(apiClient.get).not.toHaveBeenCalled();

    intersect(observers[0]);

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(1));
    expect(apiClient.get).toHaveBeenCalledWith(
      '/communications/attachments/video-1/stream',
      expect.objectContaining({
        responseType: 'blob',
        signal: expect.any(AbortSignal),
      })
    );
    const signal = getRequestSignal(0);
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('libera el vídeo temporal al cambiar de adjunto y también al desmontar', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      data: new Blob(['video'], { type: 'video/mp4' }),
    });
    vi.mocked(URL.createObjectURL)
      .mockReturnValueOnce('blob:video-old')
      .mockReturnValueOnce('blob:video-new');

    const { rerender, unmount } = render(
      <VideoWithAuth attachmentId='video-old' />
    );
    intersect();

    await waitFor(() =>
      expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    );
    const firstSignal = getRequestSignal(0);

    rerender(<VideoWithAuth attachmentId='video-new' />);

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    expect(firstSignal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:video-old');
    expect(apiClient.get).toHaveBeenLastCalledWith(
      '/communications/attachments/video-new/stream',
      expect.objectContaining({
        responseType: 'blob',
        signal: expect.any(AbortSignal),
      })
    );

    const secondSignal = getRequestSignal(1);
    expect(secondSignal.aborted).toBe(false);
    unmount();

    expect(secondSignal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:video-new');
  });
});
