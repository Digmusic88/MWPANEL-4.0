import { NotFoundException } from '@nestjs/common';
import { BlogMediaService } from './blog-media.service';
import { BlogPostStatus, BlogPostVisibility } from '../entities/blog-post.entity';

describe('BlogMediaService family visibility', () => {
  const familyUser = { id: 'family-user-id' } as any;

  function setup(classRows: Array<{ id: string }> = [], result: any = []) {
    const queryBuilder: any = {
      innerJoin: jest.fn().mockReturnThis(),
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(result),
      getOne: jest.fn().mockResolvedValue(result),
    };
    const repository: any = {
      manager: { query: jest.fn().mockResolvedValue(classRows) },
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };

    return {
      service: new BlogMediaService(repository, {} as any),
      repository,
      queryBuilder,
    };
  }

  it('solo devuelve media activa vinculada a publicaciones publicadas para familias sin clase', async () => {
    const { service, queryBuilder } = setup([], []);

    await service.findMediaForFamily(familyUser);

    expect(queryBuilder.innerJoin).toHaveBeenCalledWith('media.post', 'post');
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.status = :publishedStatus',
      { publishedStatus: BlogPostStatus.PUBLISHED },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.visibility IN (:...familyVisibilities)',
      {
        familyVisibilities: [BlogPostVisibility.PUBLIC, BlogPostVisibility.FAMILIES_ONLY],
      },
    );
  });

  it('incluye publicaciones de las clases de los hijos sin abrir otras clases', async () => {
    const { service, queryBuilder } = setup([{ id: 'class-a' }], []);

    await service.findMediaForFamily(familyUser);

    const classFilterCall = queryBuilder.andWhere.mock.calls.find(
      ([sql]: [string]) => sql.includes('classVisibility'),
    );
    expect(classFilterCall).toBeDefined();
    expect(classFilterCall[1]).toMatchObject({
      classVisibility: BlogPostVisibility.CLASS_SPECIFIC,
      classGroupIds: ['class-a'],
    });
  });

  it('no permite consultar por id una media que no sea visible para la familia', async () => {
    const { service } = setup([], null);

    await expect(service.findOneForFamily('hidden-media', familyUser))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('solo sirve por el proxy media activa de publicaciones ya publicadas', async () => {
    const media = { id: 'published-media' };
    const { service, queryBuilder } = setup([], media);

    await expect(service.findOnePublished(media.id)).resolves.toBe(media);
    expect(queryBuilder.innerJoinAndSelect).toHaveBeenCalledWith('media.post', 'post');
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'post.status = :status',
      { status: BlogPostStatus.PUBLISHED },
    );
  });

  it('oculta del proxy media suelta, inactiva o perteneciente a borradores', async () => {
    const { service } = setup([], null);

    await expect(service.findOnePublished('hidden-media'))
      .rejects.toBeInstanceOf(NotFoundException);
  });
});
