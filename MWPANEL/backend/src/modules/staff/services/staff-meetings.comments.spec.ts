import { BadRequestException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { StaffMeetingsService } from './staff-meetings.service';

describe('StaffMeetingsService agenda comments', () => {
  const meetingRepository = {};
  const agendaRepository = {};
  const userRepository = {};
  const emailService = {};
  let commentRepository: Record<string, jest.Mock>;
  let service: StaffMeetingsService;

  beforeEach(() => {
    commentRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(value => value),
      save: jest.fn(),
      findOneOrFail: jest.fn(),
      count: jest.fn(),
      remove: jest.fn(),
    };
    service = new StaffMeetingsService(
      meetingRepository as any,
      agendaRepository as any,
      commentRepository as any,
      userRepository as any,
      emailService as any,
    );
    jest.spyOn(service as any, 'findVisibleAgendaItem').mockResolvedValue({ id: 'agenda-1' });
  });

  it('ordena comentarios y respuestas como un hilo', async () => {
    commentRepository.find.mockResolvedValue([
      { id: 'root', parentCommentId: null, createdAt: new Date('2026-09-01T08:00:00Z') },
      { id: 'reply', parentCommentId: 'root', createdAt: new Date('2026-09-01T08:01:00Z') },
      { id: 'nested', parentCommentId: 'reply', createdAt: new Date('2026-09-01T08:02:00Z') },
    ]);

    const result = await service.getAgendaComments(
      'meeting-1',
      'agenda-1',
      'teacher-1',
      UserRole.TEACHER,
    );

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('root');
    expect(result[0].replies[0].id).toBe('reply');
    expect(result[0].replies[0].replies[0].id).toBe('nested');
  });

  it('rechaza responder a un comentario de otro punto', async () => {
    commentRepository.findOne.mockResolvedValue(null);

    await expect(service.createAgendaComment(
      'meeting-1',
      'agenda-1',
      { content: 'Respuesta', parentCommentId: '00000000-0000-4000-8000-000000000001' },
      'teacher-1',
      UserRole.TEACHER,
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(commentRepository.save).not.toHaveBeenCalled();
  });

  it('permite al autor y al administrador editar, pero no a otro docente', async () => {
    const comment = { id: 'comment-1', agendaId: 'agenda-1', authorId: 'owner', content: 'Original', deletedAt: null };
    commentRepository.findOne.mockResolvedValue(comment);
    commentRepository.findOneOrFail.mockImplementation(async () => comment);

    await service.updateAgendaComment(
      'meeting-1', 'agenda-1', 'comment-1', { content: 'Del autor' }, 'owner', UserRole.TEACHER,
    );
    expect(comment.content).toBe('Del autor');

    await service.updateAgendaComment(
      'meeting-1', 'agenda-1', 'comment-1', { content: 'Revisado por admin' }, 'admin-1', UserRole.ADMIN,
    );
    expect(comment.content).toBe('Revisado por admin');

    await expect(service.updateAgendaComment(
      'meeting-1', 'agenda-1', 'comment-1', { content: 'No autorizado' }, 'teacher-2', UserRole.TEACHER,
    )).rejects.toThrow('Solo el autor o un administrador');
  });

  it('elimina físicamente un comentario propio sin respuestas', async () => {
    const comment = { id: 'comment-1', agendaId: 'agenda-1', authorId: 'owner', content: 'Sin respuestas', deletedAt: null };
    commentRepository.findOne.mockResolvedValue(comment);
    commentRepository.count.mockResolvedValue(0);

    await service.deleteAgendaComment(
      'meeting-1', 'agenda-1', 'comment-1', 'owner', UserRole.TEACHER,
    );

    expect(commentRepository.remove).toHaveBeenCalledWith(comment);
    expect(commentRepository.save).not.toHaveBeenCalled();
  });

  it('anonimiza un comentario propio con respuestas para conservar el hilo ajeno', async () => {
    const comment: any = { id: 'comment-1', agendaId: 'agenda-1', authorId: 'owner', author: {}, content: 'Con respuestas', deletedAt: null };
    commentRepository.findOne.mockResolvedValue(comment);
    commentRepository.count.mockResolvedValue(2);

    await service.deleteAgendaComment(
      'meeting-1', 'agenda-1', 'comment-1', 'owner', UserRole.TEACHER,
    );

    expect(commentRepository.remove).not.toHaveBeenCalled();
    expect(commentRepository.save).toHaveBeenCalled();
    expect(comment.authorId).toBeNull();
    expect(comment.author).toBeNull();
    expect(comment.content).toBe('[Comentario eliminado]');
    expect(comment.deletedAt).toBeInstanceOf(Date);
  });
});
