import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from '../../../services/apiClient';
import MediaGalleryModal from '../MediaGalleryModal';

vi.mock('../../../services/apiClient', () => ({
  default: {
    get: vi.fn(),
  },
}));

describe('MediaGalleryModal keyboard navigation', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.get).mockResolvedValue({
      data: new Blob(['video'], { type: 'video/mp4' }),
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
      () => undefined
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('no cambia de archivo con ArrowRight cuando el foco está en el vídeo', async () => {
    const media = [
      {
        id: 'video-a',
        filename: 'video-a.mp4',
        sender: 'Ana García',
        date: '10:00',
        type: 'video' as const,
      },
      {
        id: 'video-b',
        filename: 'video-b.mp4',
        sender: 'Luis Pérez',
        date: '10:05',
        type: 'video' as const,
      },
    ];

    const { container } = render(
      <MediaGalleryModal
        visible
        media={media}
        initialIndex={0}
        onClose={vi.fn()}
      />
    );

    const video = await waitFor(() => {
      const element = container.querySelector('video');
      expect(element).not.toBeNull();
      return element as HTMLVideoElement;
    });

    video.focus();
    expect(video).toHaveFocus();
    fireEvent.keyDown(video, { key: 'ArrowRight' });

    expect(screen.getByText(/1 de 2/)).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(apiClient.get).toHaveBeenCalledWith(
      '/communications/attachments/video-a/stream',
      expect.objectContaining({ responseType: 'blob' })
    );
  });
});
