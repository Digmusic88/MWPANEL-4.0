import { BadRequestException } from '@nestjs/common';
import { AccommodationService } from './accommodation.service';
import { AccommodationStatus } from '../entities/dua-accommodation.entity';

describe('AccommodationService teacher ownership', () => {
  const accommodationRepository: any = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
  };
  const effectivenessRepository: any = {};
  const profileRepository: any = { findOne: jest.fn() };
  const teacherRepository: any = { findOne: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    profileRepository.findOne.mockResolvedValue({ id: 'profile-1' });
  });

  it('maps the authenticated user id to the teacher foreign key', async () => {
    teacherRepository.findOne.mockResolvedValue({ id: 'teacher-1' });
    accommodationRepository.create.mockImplementation((value) => value);
    accommodationRepository.save.mockResolvedValue({ id: 'accommodation-1' });
    accommodationRepository.findOne.mockResolvedValue({ id: 'accommodation-1' });
    const service = new AccommodationService(
      accommodationRepository,
      effectivenessRepository,
      profileRepository,
      teacherRepository,
    );

    await service.createAccommodation({ studentId: 'student-1', name: 'Tiempo extra' }, 'user-1');

    expect(teacherRepository.findOne).toHaveBeenCalledWith({ where: { user: { id: 'user-1' } } });
    expect(accommodationRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      requestedById: 'teacher-1',
      status: AccommodationStatus.PENDING,
    }));
  });

  it('rejects creation when no valid teacher can own the accommodation', async () => {
    teacherRepository.findOne.mockResolvedValue(null);
    const service = new AccommodationService(
      accommodationRepository,
      effectivenessRepository,
      profileRepository,
      teacherRepository,
    );

    await expect(service.createAccommodation({ studentId: 'student-1' }, 'admin-user'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(accommodationRepository.save).not.toHaveBeenCalled();
  });

  it('prevents a teacher from reading another teacher accommodation', async () => {
    accommodationRepository.findOne.mockResolvedValue({
      id: 'accommodation-1',
      requestedBy: { user: { id: 'owner-user' } },
    });
    const service = new AccommodationService(
      accommodationRepository,
      effectivenessRepository,
      profileRepository,
      teacherRepository,
    );

    await expect(service.findOneAccommodation('accommodation-1', 'other-user', false))
      .rejects.toThrow('No tiene permisos');
    await expect(service.findOneAccommodation('accommodation-1', 'owner-user', false))
      .resolves.toMatchObject({ id: 'accommodation-1' });
    await expect(service.findOneAccommodation('accommodation-1', 'admin-user', true))
      .resolves.toMatchObject({ id: 'accommodation-1' });
  });
});
