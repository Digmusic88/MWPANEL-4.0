import { NotFoundException } from '@nestjs/common';
import { BlogPostStatus, BlogPostVisibility } from '../entities';
import { BlogCommentService } from './blog-comment.service';

describe('BlogCommentService public comments', () => {
  const makeService = (post: unknown) => {
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(post),
    };
    const service = Object.create(BlogCommentService.prototype) as BlogCommentService;
    (service as any).postRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };
    return { service, queryBuilder };
  };

  it('requires a public, published and effective post and redacts all author emails', async () => {
    const { service, queryBuilder } = makeService({ id: 'post-1' });
    const comments = [{
      author: { email: 'family@example.test' },
      replies: [{ author: { email: 'other@example.test' } }],
    }];
    jest.spyOn(service, 'findByPost').mockResolvedValue(comments as any);

    await expect(service.findByPublicPost('post-1')).resolves.toBe(comments);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.status = :status',
      { status: BlogPostStatus.PUBLISHED },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.visibility = :visibility',
      { visibility: BlogPostVisibility.PUBLIC },
    );
    expect(comments[0].author.email).toBeUndefined();
    expect(comments[0].replies[0].author.email).toBeUndefined();
  });

  it('does not reveal whether comments exist when the post is not publicly accessible', async () => {
    const { service } = makeService(null);
    jest.spyOn(service, 'findByPost');

    await expect(service.findByPublicPost('private-post')).rejects.toBeInstanceOf(NotFoundException);
    expect(service.findByPost).not.toHaveBeenCalled();
  });
});
