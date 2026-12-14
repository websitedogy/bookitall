import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BookingEngineService } from './booking-engine.service';
import { BookingStatus, BookingType } from '../../common/enums/booking.enum';
import { UserRole, UserStatus } from '../../common/enums/user-role.enum';

function futureDay(offsetDays: number): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function createSubject() {
  const bookingsRepo = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((value) => ({ id: 'booking-1', ...value })),
    save: jest.fn(async (value) => value),
    update: jest.fn().mockResolvedValue({}),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    })),
  };

  const historyRepo = {
    create: jest.fn((v) => v),
    save: jest.fn(async (v) => v),
  };

  const locks = {
    withLock: jest.fn(async (_key: string, fn: () => Promise<unknown>) => fn()),
  };

  const hotels = {
    getById: jest.fn(),
  };

  const tours = {
    getById: jest.fn(),
  };

  const homeServices = {
    getById: jest.fn(),
  };

  const vendorListings = {
    getBookable: jest.fn(),
    listingUnitPrice: jest.fn().mockReturnValue(2500),
  };

  const users = {
    findById: jest.fn().mockResolvedValue({
      id: 'cust-1',
      fullName: 'Test Guest',
      phone: '9876543210',
      status: UserStatus.ACTIVE,
    }),
    getOrFail: jest.fn().mockResolvedValue({
      id: 'partner-1',
      status: UserStatus.ACTIVE,
    }),
  };

  const service = new BookingEngineService(
    bookingsRepo as never,
    historyRepo as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    locks as never,
    hotels as never,
    tours as never,
    {} as never,
    homeServices as never,
    {
      getPercent: jest.fn().mockResolvedValue(10),
      calculate: jest.fn((subtotal: number) => ({
        commissionAmount: Number((subtotal * 0.1).toFixed(2)),
        partnerAmount: Number((subtotal * 0.9).toFixed(2)),
      })),
    } as never,
    {} as never,
    { createForBooking: jest.fn().mockResolvedValue({}) } as never,
    { create: jest.fn().mockResolvedValue({}), notifyAdmins: jest.fn().mockResolvedValue({}), pushToUser: jest.fn().mockResolvedValue({}) } as never,
    { emitToUser: jest.fn(), emitToRole: jest.fn() } as never,
    vendorListings as never,
    users as never,
    {} as never,
    { assertEnabled: jest.fn().mockResolvedValue(undefined) } as never,
  );

  return {
    service,
    bookingsRepo,
    hotels,
    tours,
    homeServices,
    vendorListings,
  };
}

describe('BookingEngineService', () => {
  const checkIn = futureDay(2);
  const checkOut = futureDay(4);

  describe('Hotel occupancy and room inventory limits', () => {
    it('rejects 20 or 30 persons when vendor configured maxGuests = 2 per room', async () => {
      const { service, hotels, vendorListings } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-h1',
        title: 'Sunrise Inn',
        category: 'hotels',
        catalogId: 'hotel-1',
        userId: 'partner-1',
        photoUrls: [],
        fields: { childPolicy: 'Children Stay Free' },
      });
      hotels.getById.mockResolvedValue({
        id: 'hotel-1',
        name: 'Sunrise Inn',
        partnerId: 'partner-1',
        roomTypes: [
          { id: 'room-deluxe', name: 'Deluxe Room', maxGuests: 2, pricePerNight: '2500.00', totalRooms: 3 },
        ],
      });

      for (const excessiveGuests of [20, 30]) {
        await expect(
          service.quote({
            items: [
              {
                listingId: 'listing-h1',
                quantity: 1,
                details: {
                  hotelId: 'hotel-1',
                  roomName: 'Deluxe Room',
                  checkIn,
                  checkOut,
                  guests: excessiveGuests,
                  children: 0,
                  customerName: 'Guest One',
                  customerPhone: '9876543210',
                },
              },
            ],
          }),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('rejects children exceeding remaining capacity and rejects Children Not Allowed', async () => {
      const { service, hotels, vendorListings } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-h2',
        title: 'Quiet Villa',
        category: 'hotels',
        catalogId: 'hotel-2',
        userId: 'partner-1',
        photoUrls: [],
        fields: { childPolicy: 'Children Not Allowed' },
      });
      hotels.getById.mockResolvedValue({
        id: 'hotel-2',
        name: 'Quiet Villa',
        partnerId: 'partner-1',
        roomTypes: [
          { id: 'room-std', name: 'Standard', maxGuests: 3, pricePerNight: '2000.00', totalRooms: 2 },
        ],
      });

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-h2',
              quantity: 1,
              details: {
                roomName: 'Standard',
                checkIn,
                checkOut,
                guests: 2,
                children: 1,
                customerName: 'Guest Two',
                customerPhone: '9876543210',
              },
            },
          ],
        }),
      ).rejects.toThrow(/Children are not allowed/i);

      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-h2',
        title: 'Family Villa',
        category: 'hotels',
        catalogId: 'hotel-2',
        userId: 'partner-1',
        photoUrls: [],
        fields: { childPolicy: 'Children Welcome' },
      });

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-h2',
              quantity: 1,
              details: {
                roomName: 'Standard',
                checkIn,
                checkOut,
                guests: 2,
                children: 2,
                customerName: 'Guest Two',
                customerPhone: '9876543210',
              },
            },
          ],
        }),
      ).rejects.toThrow(/up to 3 person/i);
    });

    it('scales allowed guests by rooms booked and uses selected room rate', async () => {
      const { service, hotels, vendorListings } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-h3',
        title: 'Hill View',
        category: 'hotels',
        catalogId: 'hotel-3',
        userId: 'partner-1',
        photoUrls: [],
        fields: { childPolicy: 'Children Welcome' },
      });
      hotels.getById.mockResolvedValue({
        id: 'hotel-3',
        name: 'Hill View',
        partnerId: 'partner-1',
        roomTypes: [
          { id: 'room-a', name: 'Deluxe', maxGuests: 2, pricePerNight: '2000.00', totalRooms: 4 },
          { id: 'room-b', name: 'Suite', maxGuests: 3, pricePerNight: '4500.00', totalRooms: 2 },
        ],
      });

      const quoted = await service.quote({
        items: [
          {
            listingId: 'listing-h3',
            quantity: 2,
            details: {
              roomName: 'suite',
              checkIn,
              checkOut,
              guests: 4,
              children: 2,
              customerName: 'Family Lead',
              customerPhone: '9876543210',
            },
          },
        ],
      });

      expect(quoted.subtotal).toBe(18000);
      expect(quoted.lines[0].quantity).toBe(2);
      expect(quoted.lines[0].type).toBe(BookingType.HOTEL);
    });

    it('rejects unknown roomName and checks per-room-type night-by-night availability', async () => {
      const { service, hotels, vendorListings, bookingsRepo } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-h4',
        title: 'Ocean Stay',
        category: 'hotels',
        catalogId: 'hotel-4',
        userId: 'partner-1',
        photoUrls: [],
        fields: { childPolicy: 'Children Welcome' },
      });
      hotels.getById.mockResolvedValue({
        id: 'hotel-4',
        name: 'Ocean Stay',
        partnerId: 'partner-1',
        roomTypes: [
          { id: 'room-1', name: 'Twin', maxGuests: 2, pricePerNight: '1500.00', totalRooms: 2 },
          { id: 'room-2', name: 'King', maxGuests: 2, pricePerNight: '3000.00', totalRooms: 1 },
        ],
      });

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-h4',
              quantity: 1,
              details: {
                roomName: 'Presidential Villa',
                checkIn,
                checkOut,
                guests: 2,
                customerName: 'Guest Four',
                customerPhone: '9876543210',
              },
            },
          ],
        }),
      ).rejects.toThrow(/Room type not found/i);

      bookingsRepo.find.mockResolvedValue([
        {
          id: 'b-existing',
          type: BookingType.HOTEL,
          partnerId: 'partner-1',
          status: BookingStatus.CONFIRMED,
          details: {
            listingId: 'listing-h4',
            hotelId: 'hotel-4',
            roomTypeId: 'room-2',
            roomName: 'King',
            quantity: 1,
            checkIn,
            checkOut,
          },
        },
      ]);

      // King room is sold out for overlapping nights
      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-h4',
              quantity: 1,
              details: {
                roomName: 'King',
                checkIn,
                checkOut,
                guests: 2,
                customerName: 'Guest Four',
                customerPhone: '9876543210',
              },
            },
          ],
        }),
      ).rejects.toThrow(ConflictException);

      // Twin room is still available for the exact same dates!
      const twinQuote = await service.quote({
        items: [
          {
            listingId: 'listing-h4',
            quantity: 2,
            details: {
              roomName: 'Twin',
              checkIn,
              checkOut,
              guests: 4,
              customerName: 'Guest Four',
              customerPhone: '9876543210',
            },
          },
        ],
      });
      expect(twinQuote.subtotal).toBe(6000);
    });

    it('enforces listing-only homestay roomRates occupancy when catalog entity is missing', async () => {
      const { service, hotels, vendorListings } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-hs1',
        title: 'Coorg Homestay',
        category: 'homestay',
        catalogId: null,
        userId: 'partner-1',
        photoUrls: [],
        fields: {
          roomRates: 'Garden Cottage: ₹2800 / 3 guests guests / 2 units',
          childPolicy: 'Children Allowed',
        },
      });
      hotels.getById.mockRejectedValue(new NotFoundException());

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-hs1',
              quantity: 1,
              details: {
                roomName: 'Garden Cottage',
                checkIn,
                checkOut,
                guests: 4,
                customerName: 'Homestay Guest',
                customerPhone: '9876543210',
              },
            },
          ],
        }),
      ).rejects.toThrow(/up to 3 person/i);
    });
  });

  describe('Tours and Home Services validation and pricing', () => {
    it('enforces tour groupSize limits', async () => {
      const { service, vendorListings, tours } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-t1',
        title: 'Munnar Trek',
        category: 'tours',
        catalogId: 'tour-1',
        userId: 'partner-1',
        photoUrls: [],
        fields: { maxGroupSize: '6' },
      });
      tours.getById.mockResolvedValue({
        id: 'tour-1',
        name: 'Munnar Trek',
        partnerId: 'partner-1',
        groupSize: 6,
        pricePerPerson: '1200.00',
      });

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-t1',
              quantity: 8,
              details: { travelers: 8, travelDate: checkIn },
            },
          ],
        }),
      ).rejects.toThrow(/up to 6 traveler/i);

      await expect(
        service.quote({
          items: [
            {
              listingId: 'listing-t1',
              quantity: 2,
              details: { travelers: 2, travelDate: futureDay(-2) },
            },
          ],
        }),
      ).rejects.toThrow(/past/i);
    });

    it('uses selectedService price for home-services, local-shops, and cloud-kitchen listings', async () => {
      const { service, vendorListings, homeServices } = createSubject();
      vendorListings.getBookable.mockResolvedValue({
        id: 'listing-s1',
        title: 'Sparkle Clean',
        category: 'home-services',
        catalogId: null,
        userId: 'partner-1',
        photoUrls: [],
        fields: {
          servicePricing: JSON.stringify([
            { name: 'AC Jet Wash', amount: 799 },
            { name: 'Gas Refill', amount: 2200 },
          ]),
        },
      });
      homeServices.getById.mockRejectedValue(new NotFoundException());

      const quoted = await service.quote({
        items: [
          {
            listingId: 'listing-s1',
            quantity: 2,
            details: { selectedService: 'AC Jet Wash', scheduledAt: `${checkIn}T10:00` },
          },
        ],
      });

      expect(quoted.subtotal).toBe(1598);
    });
  });

  describe('Vendor customer phone visibility', () => {
    function makeBooking(status: BookingStatus) {
      return {
        id: 'booking-phone-1',
        bookingNumber: 'BIA-20261212-TEST01',
        type: BookingType.HOTEL,
        status,
        customerId: 'cust-1',
        partnerId: 'partner-1',
        assigneeId: null,
        escalatedToAdmin: false,
        vendorRespondBy: new Date(Date.now() + 300_000),
        createdAt: new Date(),
        details: {
          customerName: 'N. Bargav',
          customerPhone: '9966339695',
          address: '13-1-120/8, Bhadrachalam',
        },
      };
    }

    it('hides customerPhone from vendor before booking is confirmed', async () => {
      const { service, bookingsRepo } = createSubject();

      for (const status of [BookingStatus.AWAITING_PAYMENT, BookingStatus.PENDING, BookingStatus.CANCELLED, BookingStatus.REFUNDED]) {
        const row = makeBooking(status);
        bookingsRepo.findOne.mockResolvedValueOnce(row);
        const view = await service.getForUser(row.id, 'partner-1', UserRole.PARTNER);
        expect(view.details?.customerPhone).toBeUndefined();
        if (status === BookingStatus.PENDING) {
          expect(view.details?.address).toBe('13-1-120/8, Bhadrachalam');
        }
      }

      const pendingRow = makeBooking(BookingStatus.PENDING);
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[pendingRow], 1]),
      };
      bookingsRepo.createQueryBuilder.mockReturnValueOnce(qb as never);
      const list = await service.listForUser('partner-1', UserRole.PARTNER, 1, 20, 'orders');
      expect(list.data[0]?.details?.customerPhone).toBeUndefined();
      expect(list.data[0]?.details?.address).toBe('13-1-120/8, Bhadrachalam');
    });

    it('shows customerPhone to vendor after booking is confirmed, assigned, in progress, or completed', async () => {
      const { service, bookingsRepo } = createSubject();

      for (const status of [BookingStatus.CONFIRMED, BookingStatus.ASSIGNED, BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED]) {
        const row = makeBooking(status);
        bookingsRepo.findOne.mockResolvedValueOnce(row);
        const view = await service.getForUser(row.id, 'partner-1', UserRole.PARTNER);
        expect(view.details?.customerPhone).toBe('9966339695');
      }
    });

    it('keeps customerPhone visible to customer and admin even while pending', async () => {
      const { service, bookingsRepo } = createSubject();
      const pending = makeBooking(BookingStatus.PENDING);

      bookingsRepo.findOne.mockResolvedValueOnce(pending);
      const customerView = await service.getForUser(pending.id, 'cust-1', UserRole.CUSTOMER);
      expect(customerView.details?.customerPhone).toBe('9966339695');

      bookingsRepo.findOne.mockResolvedValueOnce(pending);
      const adminView = await service.getForUser(pending.id, 'admin-1', UserRole.SUPER_ADMIN);
      expect(adminView.details?.customerPhone).toBe('9966339695');
    });

    it('hides driverPhone from customer until driver booking is confirmed', async () => {
      const { service, bookingsRepo } = createSubject();
      const makeDriverBooking = (status: BookingStatus) => ({
        ...makeBooking(status),
        id: 'booking-driver-1',
        type: BookingType.HOME_SERVICE,
        details: {
          listingCategory: 'drivers',
          customerName: 'N. Bargav',
          customerPhone: '9966339695',
          driverPhone: '9123456780',
          address: '13-1-120/8, Bhadrachalam',
        },
      });

      for (const status of [BookingStatus.AWAITING_PAYMENT, BookingStatus.PENDING, BookingStatus.CANCELLED, BookingStatus.REFUNDED]) {
        bookingsRepo.findOne.mockResolvedValueOnce(makeDriverBooking(status));
        const view = await service.getForUser('booking-driver-1', 'cust-1', UserRole.CUSTOMER);
        expect(view.details?.driverPhone).toBeUndefined();
      }

      for (const status of [BookingStatus.CONFIRMED, BookingStatus.ASSIGNED, BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED]) {
        bookingsRepo.findOne.mockResolvedValueOnce(makeDriverBooking(status));
        const view = await service.getForUser('booking-driver-1', 'cust-1', UserRole.CUSTOMER);
        expect(view.details?.driverPhone).toBe('9123456780');
      }
    });
  });
});
