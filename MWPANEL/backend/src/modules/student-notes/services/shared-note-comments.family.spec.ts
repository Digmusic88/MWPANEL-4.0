import { NotFoundException } from '@nestjs/common';
import { SharedNoteCommentsService } from './shared-note-comments.service';

describe('SharedNoteCommentsService family moderation', () => {
  const commentsRepository = {
    update: jest.fn(),
  };
  const dataSource = {
    query: jest.fn(),
  };
  const service = new SharedNoteCommentsService(
    commentsRepository as any,
    {} as any,
    {} as any,
    dataSource as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('hace borrado lógico cuando la relación familiar está acreditada', async () => {
    dataSource.query.mockResolvedValue([{ id: 'comment-1' }]);

    await service.deleteCommentAsFamily('comment-1', 'family-user-1');

    expect(commentsRepository.update).toHaveBeenCalledWith(
      { id: 'comment-1' },
      { isActive: false },
    );
  });

  it('no confirma eliminaciones sin acceso familiar', async () => {
    dataSource.query.mockResolvedValue([]);

    await expect(service.deleteCommentAsFamily('comment-1', 'unrelated-user'))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(commentsRepository.update).not.toHaveBeenCalled();
  });
});
