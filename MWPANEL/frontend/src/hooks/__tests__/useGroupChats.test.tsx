import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/communications.service', () => ({
  communicationsService: {
    getGroupChatDetail: vi.fn(),
    getGroupChatMessages: vi.fn(),
    markGroupChatAsRead: vi.fn(),
    getMyGroupChats: vi.fn(),
  },
}));

import { communicationsService } from '../../services/communications.service';
import { useGroupChats } from '../useGroupChats';

const makeMessage = (id: string) => ({
  id,
  content: `<p>${id}</p>`,
  contentType: 'html' as const,
  sender: {
    id: 'sender-1',
    firstName: 'Ana',
    lastName: 'García',
    role: 'teacher',
  },
  isRead: true,
  createdAt: '2026-08-02T10:00:00.000Z',
});

describe('useGroupChats pagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(communicationsService.getGroupChatDetail).mockResolvedValue({
      id: 'group-1',
      title: 'Tutoría',
      participants: [],
    } as never);
    vi.mocked(communicationsService.markGroupChatAsRead).mockResolvedValue(
      undefined
    );
    vi.mocked(communicationsService.getMyGroupChats).mockResolvedValue([]);
  });

  it('carga 50 recientes y antepone la página anterior sin duplicados', async () => {
    const initialPage = [
      makeMessage('extra-old'),
      ...Array.from({ length: 50 }, (_, index) =>
        makeMessage(`recent-${index}`)
      ),
    ];
    const olderPage = Array.from({ length: 10 }, (_, index) =>
      makeMessage(`older-${index}`)
    );
    vi.mocked(communicationsService.getGroupChatMessages)
      .mockResolvedValueOnce(initialPage)
      .mockResolvedValueOnce(olderPage);

    const { result } = renderHook(() => useGroupChats());

    await act(async () => {
      await result.current.selectGroup('group-1');
    });

    expect(result.current.messages).toHaveLength(50);
    expect(result.current.messages[0].id).toBe('recent-0');
    expect(result.current.hasMoreMessages).toBe(true);
    expect(communicationsService.getGroupChatMessages).toHaveBeenNthCalledWith(
      1,
      'group-1',
      51
    );

    let loadedCount = 0;
    await act(async () => {
      loadedCount = await result.current.loadMoreMessages('group-1');
    });

    expect(loadedCount).toBe(10);
    expect(result.current.messages).toHaveLength(60);
    expect(result.current.messages[0].id).toBe('older-0');
    expect(result.current.messages[10].id).toBe('recent-0');
    expect(result.current.hasMoreMessages).toBe(false);
    expect(communicationsService.getGroupChatMessages).toHaveBeenNthCalledWith(
      2,
      'group-1',
      51,
      50
    );
  });

  it('limpia el grupo y sus mensajes si falla el cambio a otro grupo', async () => {
    vi.mocked(communicationsService.getGroupChatDetail)
      .mockResolvedValueOnce({
        id: 'group-a',
        title: 'Grupo A',
        participants: [],
      } as never)
      .mockRejectedValueOnce(new Error('No se pudo cargar el grupo B'));
    vi.mocked(communicationsService.getGroupChatMessages).mockResolvedValue([
      makeMessage('message-a'),
    ]);

    const { result } = renderHook(() => useGroupChats());

    await act(async () => {
      await result.current.selectGroup('group-a');
    });

    expect(result.current.currentGroup?.id).toBe('group-a');
    expect(result.current.messages).toHaveLength(1);

    await act(async () => {
      await result.current.selectGroup('group-b');
    });

    expect(result.current.currentGroup).toBeNull();
    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toBe('Error al cargar el grupo');
  });
});
