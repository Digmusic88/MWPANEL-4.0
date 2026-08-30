import { BlogPostStatus, BlogPostVisibility } from '../entities';
import { BlogService } from './blog.service';

describe('BlogService anonymous visibility', () => {
  it('only exposes public posts that are published and already effective', async () => {
    const service = Object.create(BlogService.prototype) as BlogService;
    const queryBuilder = {
      andWhere: jest.fn().mockReturnThis(),
    } as any;

    await (service as any).applyVisibilityFilters(queryBuilder, undefined);

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.visibility = :visibility',
      { visibility: BlogPostVisibility.PUBLIC },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.status = :publicStatus',
      { publicStatus: BlogPostStatus.PUBLISHED },
    );
    const effectiveDateCall = queryBuilder.andWhere.mock.calls.find(
      ([condition]: [string]) => condition.includes('post.publishDate <= :now'),
    );
    expect(effectiveDateCall).toBeDefined();
    expect(effectiveDateCall[1].now).toBeInstanceOf(Date);
  });

  it('redacts post and comment author emails in anonymous responses', () => {
    const service = Object.create(BlogService.prototype) as BlogService;
    const posts = [{
      author: { email: 'teacher@example.test' },
      comments: [{ author: { email: 'family@example.test' } }],
    }];

    (service as any).redactPublicAuthorEmails(posts);

    expect(posts[0].author.email).toBeUndefined();
    expect(posts[0].comments[0].author.email).toBeUndefined();
  });
});
