import { NotFoundException } from '@nestjs/common';
import { BlogCategoryService } from './blog-category.service';

describe('BlogCategoryService public reads', () => {
  it('lists only active categories', async () => {
    const repository = { find: jest.fn().mockResolvedValue([]) };
    const service = new BlogCategoryService(repository as any);

    await service.findAllPublic();

    expect(repository.find).toHaveBeenCalledWith({
      where: { isActive: true },
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  });

  it('treats an inactive or missing category as not found publicly', async () => {
    const repository = { findOne: jest.fn().mockResolvedValue(null) };
    const service = new BlogCategoryService(repository as any);

    await expect(service.findOnePublic('category-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findOne).toHaveBeenCalledWith({
      where: { id: 'category-1', isActive: true },
    });
  });
});
