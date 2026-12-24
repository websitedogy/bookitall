import { VendorListingsService } from './vendor-listings.service';
import { ListingStatus } from './entities/vendor-listing.entity';
import { ToursService } from '../tours/tours.service';
import { Tour } from '../tours/entities/tour.entity';
import { UserStatus } from '../../common/enums/user-role.enum';

function createTourListingSubject(initialListing: Record<string, unknown>, existingTour?: Record<string, unknown> | null) {
  const savedTours: Record<string, unknown>[] = [];
  const tourRepo = {
    create: jest.fn((value: Record<string, unknown>) => ({ id: 'tour-1', ...value })),
    save: jest.fn(async (value: Record<string, unknown>) => {
      savedTours.push(value);
      return value;
    }),
    findOne: jest.fn(async () => existingTour ?? null),
    update: jest.fn().mockResolvedValue({}),
  };

  const listingRow = { ...initialListing };
  const listingsRepo = {
    findOne: jest.fn(async () => listingRow),
    save: jest.fn(async (value: Record<string, unknown>) => Object.assign(listingRow, value)),
  };

  const users = {
    getOrFail: jest.fn(async (id: string) => ({
      id,
      fullName: 'Araku Travels',
      status: UserStatus.PENDING_VERIFICATION,
    })),
    setStatus: jest.fn().mockResolvedValue(undefined),
  };

  const toursService = new ToursService(tourRepo as never);
  const dataSource = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === Tour) return tourRepo;
      throw new Error(`Unexpected repository lookup: ${String(entity)}`);
    }),
  };

  const service = new VendorListingsService(
    listingsRepo as never,
    users as never,
    {} as never,
    {} as never,
    toursService,
    { notifyAdmins: jest.fn() } as never,
    { assertEnabled: jest.fn(), listEnabled: jest.fn() } as never,
    dataSource as never,
  );

  return { service, tourRepo, listingsRepo, users, savedTours, listingRow };
}

describe('VendorListingsService accept() for tours', () => {
  it('sanitizes formatted price, duration, groupSize, long destination/name, and missing photoUrls', async () => {
    const longDestination = `${'Araku Valley '.repeat(12)}Scenic Viewpoint`.trim();
    const longPackageName = `${'Grand Visakhapatnam Lambasingi Araku '.repeat(6)}Special Package`.trim();
    const { service, savedTours, listingsRepo, users, listingRow } = createTourListingSubject({
      id: 'listing-tour-1',
      userId: 'user-1',
      category: 'tours',
      title: longPackageName,
      mobileNumber: '9876543210',
      photoUrls: null,
      status: ListingStatus.PENDING,
      catalogId: null,
      fields: {
        packageName: longPackageName,
        destinations: longDestination,
        city: 'Visakhapatnam',
        duration: '2-3 Days / 2026-12-24',
        groupSize: '10 to 25 (or 9999999999)',
        price: '₹1,500 / person',
        inclusions: 'Breakfast, Sightseeing, Campfire',
      },
    });

    const result = await service.accept('listing-tour-1', 'admin-1');

    expect(result.status).toBe(ListingStatus.ACCEPTED);
    expect(listingRow.catalogId).toBe('tour-1');
    expect(listingsRepo.save).toHaveBeenCalledTimes(1);
    expect(users.setStatus).toHaveBeenCalledWith('user-1', UserStatus.ACTIVE);

    expect(savedTours).toHaveLength(1);
    const created = savedTours[0] as {
      name: string;
      slug: string;
      destination: string;
      city: string;
      durationDays: number;
      durationHours: number | null;
      pricePerPerson: string;
      groupSize: number;
      coverImageUrl: string;
    };
    expect(created.name.length).toBeLessThanOrEqual(180);
    expect(created.slug.length).toBeLessThanOrEqual(200);
    expect(created.destination.length).toBeLessThanOrEqual(120);
    expect(created.city).toBe('Visakhapatnam');
    expect(created.durationDays).toBe(2);
    expect(created.durationHours).toBeNull();
    expect(created.pricePerPerson).toBe('1500.00');
    expect(created.groupSize).toBe(10000);
    expect(created.coverImageUrl).toBe('/categories/tours.png');
  });

  it('generates fallback slug prefix for non-ASCII tour names and syncs existing catalog tour safely', async () => {
    const existingTour = {
      id: 'tour-existing-1',
      pricePerPerson: '1200.00',
      coverImageUrl: '/categories/tours.png',
    };
    const { service, savedTours } = createTourListingSubject(
      {
        id: 'listing-tour-2',
        userId: 'user-2',
        category: 'tours',
        title: 'అరకు టూర్',
        mobileNumber: '9876543211',
        photoUrls: [],
        status: ListingStatus.PENDING,
        catalogId: 'tour-existing-1',
        fields: {
          packageName: 'అరకు టూర్',
          destinations: 'Araku, Borra Caves',
          city: 'Visakhapatnam',
          duration: '6 Hours',
          maxGroupSize: '4-12',
          price: '2,499',
        },
      },
      existingTour,
    );

    await service.accept('listing-tour-2', 'admin-1');

    expect(savedTours).toHaveLength(1);
    const updated = savedTours[0] as {
      durationDays: number;
      durationHours: number | null;
      pricePerPerson: string;
      groupSize: number;
      destination: string;
      isActive: boolean;
    };
    expect(updated.durationDays).toBe(1);
    expect(updated.durationHours).toBe(6);
    expect(updated.pricePerPerson).toBe('2499.00');
    expect(updated.groupSize).toBe(12);
    expect(updated.destination).toBe('Araku');
    expect(updated.isActive).toBe(true);

    const { tourRepo } = createTourListingSubject({
      id: 'listing-tour-3',
      userId: 'user-3',
      category: 'tours',
      title: 'అరకు టూర్',
      photoUrls: [],
      status: ListingStatus.PENDING,
      catalogId: null,
      fields: { packageName: 'అరకు టూర్', price: 'Free' },
    });
    const standalone = new ToursService(tourRepo as never);
    const row = (await standalone.create('user-3', {
      name: 'అరకు టూర్',
      description: '',
      destination: 'Araku',
      city: 'Visakhapatnam',
      durationDays: 1,
      durationHours: null,
      pricePerPerson: Number.NaN,
      coverImageUrl: '',
    })) as unknown as { slug: string; pricePerPerson: string };
    expect(row.slug.startsWith('tour-')).toBe(true);
    expect(row.pricePerPerson).toBe('0.00');
  });

  it('ensures duration_hours column exists on ToursService startup', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const service = new ToursService({ query } as never);
    await service.onModuleInit();
    expect(query).toHaveBeenCalledWith('ALTER TABLE tours ADD COLUMN IF NOT EXISTS duration_hours integer');
  });
});
