import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ListingStatus, VendorListing } from './entities/vendor-listing.entity';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { PartnerType, UserStatus, isPanelRole } from '../../common/enums/user-role.enum';
import { normalizeMobile } from '../../common/utils/phone';
import { CabsService } from '../cabs/cabs.service';
import { HomeServicesService } from '../home-services/home-services.service';
import { ToursService } from '../tours/tours.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformServicesService } from '../platform-services/platform-services.service';
import { geocodeIndiaAddress, isUsableCoord } from '../../common/utils/geocode';
import { vendorListingCanonicalPath } from '../../common/utils/listing-path';
import { NotificationType } from '../../common/enums/notification.enum';
import { Hotel } from '../hotels/entities/hotel.entity';
import { HotelRoomType } from '../hotels/entities/hotel-room-type.entity';
import { Tour } from '../tours/entities/tour.entity';
import { HomeService } from '../home-services/entities/home-service.entity';
import { Vehicle } from '../cabs/entities/vehicle.entity';
import { BookingReview } from '../booking-engine/entities/booking-review.entity';
import { parseMaxGuestsValue, parseRoomRates } from '../hotels/room-rates.util';
import { slugify } from '../../common/utils/slugify';

const FORMS: Record<string, { required: string[]; titleField: string; partnerType: PartnerType }> = {
  cabs: { required: ['shopName', 'mobileNumber', 'cabType', 'bookingType', 'price', 'priceUnit', 'district', 'coverageType'], titleField: 'shopName', partnerType: PartnerType.CAB },
  beautician: { required: ['beauticianName', 'mobileNumber', 'serviceType', 'location', 'serviceArea', 'price', 'priceUnit'], titleField: 'beauticianName', partnerType: PartnerType.HOME_SERVICE },
  electrician: { required: ['electricianName', 'mobileNumber', 'experienceYears', 'servicesOffered', 'customerType', 'visitCharge', 'location', 'serviceArea', 'price', 'priceUnit'], titleField: 'electricianName', partnerType: PartnerType.HOME_SERVICE },
  plumber: { required: ['plumberName', 'mobileNumber', 'experienceYears', 'servicesOffered', 'customerType', 'visitCharge', 'hourlyCharge', 'location', 'serviceArea', 'price', 'priceUnit'], titleField: 'plumberName', partnerType: PartnerType.HOME_SERVICE },
  cleaning: { required: ['cleanerName', 'mobileNumber', 'servicesOffered', 'location', 'serviceArea', 'price', 'priceUnit'], titleField: 'cleanerName', partnerType: PartnerType.HOME_SERVICE },
  ac: { required: ['technicianName', 'mobileNumber', 'experienceYears', 'servicesOffered', 'acType', 'visitCharge', 'hourlyCharge', 'location', 'serviceArea', 'price', 'priceUnit'], titleField: 'technicianName', partnerType: PartnerType.HOME_SERVICE },
  carpenter: { required: ['carpenterName', 'mobileNumber', 'experienceYears', 'servicesOffered', 'workType', 'visitCharge', 'hourlyCharge', 'materialResponsibility', 'district', 'coverageType', 'price', 'priceUnit'], titleField: 'carpenterName', partnerType: PartnerType.HOME_SERVICE },
  painting: { required: ['painterName', 'mobileNumber', 'experienceYears', 'servicesOffered', 'workType', 'visitCharge', 'hourlyCharge', 'materialResponsibility', 'district', 'coverageType', 'price', 'priceUnit'], titleField: 'painterName', partnerType: PartnerType.HOME_SERVICE },
  appliance: { required: ['technicianName', 'mobileNumber', 'experienceYears', 'applianceType', 'serviceType', 'visitCharge', 'hourlyCharge', 'district', 'coverageType', 'price', 'priceUnit'], titleField: 'technicianName', partnerType: PartnerType.HOME_SERVICE },
  jobs: { required: ['companyName', 'mobileNumber', 'industry', 'location', 'jobTitle', 'department', 'jobType', 'experienceRequired', 'qualification', 'numberOfVacancies', 'salaryRange', 'workLocation', 'workMode', 'shift', 'jobDescription', 'responsibilities', 'requiredSkills', 'lastDateToApply', 'howToApply', 'applicationEmail'], titleField: 'companyName', partnerType: PartnerType.HOME_SERVICE },
  tours: { required: ['shopName', 'mobileNumber', 'packageName', 'destinations', 'price', 'priceUnit'], titleField: 'shopName', partnerType: PartnerType.TOUR },
  'public-transport': { required: ['vehicleType', 'vehicleNumber', 'vehicleMake', 'vehicleModel', 'manufacturingYear', 'seats', 'driverName', 'mobileNumber', 'dateOfBirth', 'address', 'drivingLicenceNumber', 'serviceType', 'price'], titleField: 'driverName', partnerType: PartnerType.HOME_SERVICE },
  drivers: { required: ['driverName', 'mobileNumber', 'experienceYears', 'vehicleTypes', 'transmission', 'serviceType', 'location', 'price', 'priceUnit'], titleField: 'driverName', partnerType: PartnerType.HOME_SERVICE },
  'goods-transport': { required: ['vehicleType', 'vehicleNumber', 'vehicleMake', 'vehicleModel', 'manufacturingYear', 'loadCapacity', 'driverName', 'mobileNumber', 'address', 'drivingLicenceNumber', 'price'], titleField: 'driverName', partnerType: PartnerType.HOME_SERVICE },
  'packers-movers': { required: ['companyName', 'ownerName', 'mobileNumber', 'address', 'serviceType'], titleField: 'companyName', partnerType: PartnerType.HOME_SERVICE },
  'cloud-kitchen': { required: ['kitchenName', 'ownerName', 'mobileNumber', 'location', 'cuisineType', 'price', 'priceUnit'], titleField: 'kitchenName', partnerType: PartnerType.HOME_SERVICE },
  'local-shops': { required: ['shopName', 'ownerName', 'mobileNumber', 'location', 'shopCategory', 'price', 'priceUnit'], titleField: 'shopName', partnerType: PartnerType.HOME_SERVICE },
};

const HOME_CATEGORY: Record<string, string> = {
  beautician: 'Salon at home',
  electrician: 'Electrical',
  plumber: 'Plumbing',
  cleaning: 'Cleaning',
  ac: 'AC',
  carpenter: 'Carpenter',
  painting: 'Painting',
  appliance: 'Appliance',
  'public-transport': 'Public Transport',
  drivers: 'Drivers',
  'goods-transport': 'Goods Transport',
  'packers-movers': 'Packers & Movers',
  'cloud-kitchen': 'Cloud Kitchen',
  'local-shops': 'Local Shops',
};

const LABELS: Record<string, string> = {
  hotels: 'Hotels',
  homestay: 'Homestay',
  homestays: 'Homestay',
  tours: 'Tours',
  cabs: 'Cabs',
  electrician: 'Electrician',
  plumber: 'Plumber',
  ac: 'AC',
  cleaning: 'Cleaning',
  jobs: 'Jobs',
  beautician: 'Beauty',
  painting: 'Painting',
  carpenter: 'Carpenter',
  appliance: 'Appliance',
  'public-transport': 'Public Transport',
  drivers: 'Drivers',
  'goods-transport': 'Goods Transport',
  'packers-movers': 'Packers & Movers',
  'cloud-kitchen': 'Cloud Kitchen',
  'local-shops': 'Local Shops',
};

const FIELD_LABELS: Record<string, string> = {
  businessName: 'Consultancy / business name',
  transmission: 'Transmission',
  languages: 'Languages known',
  tripType: 'Trip preference',
  operatorName: 'Operator / service name',
  companyName: 'Company name',
  manufacturingYear: 'Manufacturing year',
  dateOfBirth: 'Date of birth',
  drivingLicenceNumber: 'Driving licence number',
  vehicleMake: 'Vehicle make',
  kitchenName: 'Cloud kitchen name',
  foodTypes: 'Food types',
  shopCategory: 'Shop type',
  productType: 'Items',
  products: 'Item prices',
  serviceLocations: 'Service locations',
  loadCapacity: 'Load capacity',
  ownerSame: 'Owner drives',
  permitDocument: 'Permit',
  routeType: 'Route type',
  loadType: 'Load type',
  moveType: 'Move type',
  cuisineType: 'Cuisine',
  kitchenType: 'Kitchen type',
  capacity: 'Capacity',
  ownerName: 'Owner / contact person',
  email: 'Email',
  phone: 'Phone',
  houseNumber: 'Door number',
  street: 'Street',
  address: 'Address',
  city: 'City',
  area: 'Area',
  state: 'State',
  location: 'Location',
  sectors: 'Sectors',
  servicesOffered: 'Services',
  experienceYears: 'Years of experience',
  description: 'Additional information',
  price: 'Price',
  priceFrom: 'Starting price',
  feeFrom: 'Starting fee',
  entryPrice: 'Entry price',
  visitCharge: 'Visit charge',
  perKm: 'Rate per km',
  priceUnit: 'Price unit',
  mobileNumber: 'Phone',
  shopName: 'Shop name',
  packageName: 'Package',
  destinations: 'Destinations',
  duration: 'Duration',
  groupSize: 'Group size',
  inclusions: 'Inclusions',
  packagePricing: 'Package pricing',
  travelType: 'Travel type',
  transportOptions: 'Transport options',
  minGroupSize: 'Minimum group size',
  maxGroupSize: 'Maximum group size',
  pickupAvailable: 'Pickup available',
  pickupPoint: 'Pickup point',
  dropPoint: 'Drop point',
  food: 'Food',
  licenseStatus: 'License status',
  licenseDocument: 'License document',
  tripDuration: 'Trip duration',
  dropAvailable: 'Drop available',
  advancePayment: 'Advance payment',
  availableFrom: 'Available from',
  availableUntil: 'Available until',
  departureTime: 'Departure time',
  returnTime: 'Return time',
  driverName: 'Driver name',
  driverMobile: 'Driver mobile',
  providerType: 'Provider type',
  whatsapp: 'WhatsApp',
  vehicleFares: 'Vehicle fares',
  vehicleFeatures: 'Vehicle features',
  minKm: 'Minimum KM',
  minHours: 'Minimum hours',
  extraKmCharge: 'Extra KM charge',
  waitingCharge: 'Waiting charge',
  nightCharge: 'Night charge',
  driverAllowance: 'Driver allowance',
  drivingExperience: 'Driving experience',
  documents: 'Documents',
  bookingMode: 'Booking mode',
  advanceNotice: 'Advance notice',
  driverAvailability: 'Driver availability',
  cabType: 'Cab type',
  vehicleType: 'Vehicle type',
  vehicleModel: 'Vehicle',
  vehicleNumber: 'Vehicle number',
  vehicleTypes: 'Vehicles',
  seats: 'Seating capacity',
  bookingType: 'Booking type',
  licenseNumber: 'Driving licence',
  stayKind: 'Stay type',
  hostOnProperty: 'Host on property',
  meals: 'Meals',
  houseRules: 'House rules',
  maxGuests: 'Max guests',
  hotelName: 'Hotel name',
  hotelType: 'Hotel type',
  starCategory: 'Star / category',
  checkPolicy: 'Check-in / check-out policy',
  roomRates: 'Room rates',
  roomFeatures: 'Room features',
  facilities: 'Property facilities',
  extraGuestCharge: 'Extra guest charge',
  childPolicy: 'Child policy',
  booking24x7: '24x7 booking',
  cancellation: 'Cancellation',
  roomType: 'Room type',
  checkIn: 'Check-in',
  checkOut: 'Check-out',
  checkInTime: 'Check-in',
  checkOutTime: 'Check-out',
  electricianName: 'Business / electrician name',
  customerType: 'Customer type',
  emergency: 'Emergency service',
  availableDays: 'Available days',
  availableTime: 'Available time',
  district: 'District',
  mandals: 'Mandals',
  coverageType: 'Service coverage',
  plumberName: 'Plumber / business name',
  hourlyCharge: 'Hourly charge',
  fullDayCharge: 'Full day charge',
  teamSize: 'Service team size',
  technicianName: 'Technician name',
  carpenterName: 'Business / carpenter name',
  tools: 'Tools available',
  materialResponsibility: 'Material responsibility',
  painterName: 'Business / painter name',
  paintTypes: 'Paint types supported',
  cleanerName: 'Name',
  propertyType: 'Property type',
  startingCharge: 'Starting service charge',
  beauticianName: 'Name',
  servicePricing: 'Service pricing',
  productResponsibility: 'Product responsibility',
  openingTime: 'Opening time',
  closingTime: 'Closing time',
  bookingBuffer: 'Booking buffer',
  serviceFor: 'Service for',
  serviceType: 'Service type',
  workType: 'Work type',
  specialization: 'Specialization',
  primarySkill: 'Focus',
  availability: 'Availability',
  coverage: 'Coverage',
  includesPacking: 'Packing included',
  acType: 'AC type',
  applianceType: 'Appliances serviced',
  serviceMode: 'Service mode',
  spareParts: 'Spare parts',
  paintingType: 'Painting type',
  cleaningType: 'Cleaning type',
  serviceArea: 'Service area',
  serviceKm: 'Service area KM',
  cleaningItems: 'What they clean',
  workChargesNote: 'Work charges',
  beautyServices: 'Beauty services',
  gender: 'Gender',
  brand: 'Brand',
  material: 'Material',
};

const SEARCH_NAME_FIELDS = [
  'hotelName',
  'shopName',
  'packageName',
  'driverName',
  'kitchenName',
  'companyName',
  'electricianName',
  'plumberName',
  'cleanerName',
  'technicianName',
  'carpenterName',
  'painterName',
  'beauticianName',
  'jobTitle',
  'serviceName',
];

const SEARCH_PLACE_FIELDS = ['location', 'city', 'area', 'state', 'address', 'street', 'destinations', 'serviceType', 'vehicleType', 'vehicleTypes', 'transmission'];

const SEARCH_TEXT_FIELDS = [...SEARCH_NAME_FIELDS, ...SEARCH_PLACE_FIELDS];

function listingVisibleMatch(row: VendorListing, needle: string) {
  const q = needle.toLowerCase();
  const fields = row.fields ?? {};
  const chunks = [
    row.title,
    row.category.replace(/-/g, ' '),
    ...SEARCH_NAME_FIELDS.map((field) => fields[field] ?? ''),
    fields.city,
    fields.area,
    fields.destinations,
    ...(q.length >= 3 ? [fields.location, fields.address, fields.street, fields.state, fields.serviceType, fields.vehicleType] : []),
  ];
  return chunks.some((value) => (value ?? '').toLowerCase().includes(q));
}

function listingSearchRank(row: VendorListing, needle: string) {
  const q = needle.toLowerCase();
  const title = row.title.toLowerCase();
  const category = row.category.replace(/-/g, ' ').toLowerCase();
  const blob = SEARCH_TEXT_FIELDS.map((field) => (row.fields?.[field] ?? '').toLowerCase()).join(' ');
  if (title.startsWith(q)) return 0;
  if (title.includes(q)) return 1;
  if (category.startsWith(q) || category.includes(q)) return 2;
  if (blob.includes(q)) return 3;
  return 4;
}

function vendorHeld(status: UserStatus) {
  return status === UserStatus.INACTIVE || status === UserStatus.SUSPENDED;
}

function parseCoord(value?: string | null) {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

@Injectable()
export class VendorListingsService {
  constructor(
    @InjectRepository(VendorListing) private readonly listings: Repository<VendorListing>,
    private readonly users: UsersService,
    private readonly cabs: CabsService,
    private readonly homeServices: HomeServicesService,
    private readonly tours: ToursService,
    private readonly notes: NotificationsService,
    private readonly platformServices: PlatformServicesService,
    private readonly dataSource: DataSource,
  ) {}

  async create(userId: string, category: string, raw: Record<string, string>, photoUrls: string[]) {
    await this.platformServices.assertEnabled(category);
    const spec = FORMS[category];
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      const scalar = Array.isArray(value) ? value[0] : value;
      if (scalar == null || scalar === '') continue;
      const text = String(scalar).trim();
      if (text) fields[key] = text;
    }

    if (!fields.mobileNumber && fields.phone) {
      fields.mobileNumber = fields.phone.replace(/\s/g, '');
    }
    if (!fields.price && fields.priceFrom) fields.price = fields.priceFrom;
    if (!fields.price && fields.feeFrom) fields.price = fields.feeFrom;
    if (!fields.price && fields.visitCharge) {
      const amount = Number(String(fields.visitCharge).replace(/[^\d.]/g, ''));
      if (Number.isFinite(amount) && amount > 0) fields.price = String(amount);
    }
    if (!fields.priceUnit && fields.visitCharge) fields.priceUnit = 'PER_VISIT';

    if (spec) {
      for (const name of spec.required) {
        if (!fields[name]) {
          throw new BadRequestException(`Please fill in ${name}`);
        }
      }
      if (spec.required.includes('price')) {
        const parsedPrice = this.parseAmount(fields.price);
        if (parsedPrice == null || parsedPrice <= 0) {
          throw new BadRequestException('Please enter a valid price');
        }
      }
    }
    if (fields.mobileNumber && !/^\d{10}$/.test(fields.mobileNumber.replace(/\s/g, ''))) {
      throw new BadRequestException('Enter a 10-digit mobile number');
    }
    await this.assertCategoryAvailable(userId, category, fields.vehicleNumber);

    const user = await this.users.getOrFail(userId);
    const title =
      (spec ? fields[spec.titleField] : '') ||
      fields.shopName ||
      fields.serviceName ||
      fields.hotelName ||
      fields.packageName ||
      fields.driverName ||
      fields.businessName ||
      fields.propertyName ||
      fields.operatorName ||
      fields.companyName ||
      fields.kitchenName ||
      category;
    fields.listedBy = user.fullName;
    await this.users.markAsVendor(userId, title, fields.mobileNumber || user.phone, spec?.partnerType ?? PartnerType.HOME_SERVICE);

    const listing = await this.listings.save(
      this.listings.create({
        userId,
        category,
        title,
        mobileNumber: fields.mobileNumber,
        fields,
        photoUrls,
        catalogId: null,
        status: ListingStatus.PENDING,
        latitude: parseCoord(fields.latitude),
        longitude: parseCoord(fields.longitude),
      }),
    );
    await this.notifyNewPost(listing);
    return listing;
  }

  async update(userId: string, id: string, raw: Record<string, string>, photoUrls: string[], keepPhotoUrls?: string[]) {
    const listing = await this.listings.findOne({ where: { id } });
    if (!listing || listing.deletedAt || listing.userId !== userId) {
      throw new NotFoundException('Listing not found');
    }

    const fields = { ...(listing.fields ?? {}) };
    for (const [key, value] of Object.entries(raw)) {
      const scalar = Array.isArray(value) ? value[0] : value;
      if (scalar == null) continue;
      const text = String(scalar).trim();
      if (text) fields[key] = text;
      else delete fields[key];
    }
    if (!fields.mobileNumber && fields.phone) fields.mobileNumber = fields.phone.replace(/\s/g, '');
    if (fields.mobileNumber && !/^\d{10}$/.test(fields.mobileNumber.replace(/\s/g, ''))) {
      throw new BadRequestException('Enter a 10-digit mobile number');
    }

    const title =
      ((listing.category === 'hotels' || listing.category === 'homestay') && fields.hotelName) ||
      fields.shopName || fields.serviceName || fields.hotelName || fields.packageName || fields.driverName ||
      fields.businessName || fields.propertyName || fields.operatorName || fields.companyName || fields.kitchenName ||
      listing.title;
    listing.title = title;
    listing.mobileNumber = fields.mobileNumber || listing.mobileNumber;
    listing.fields = fields;
    if (keepPhotoUrls) listing.photoUrls = [...keepPhotoUrls, ...photoUrls].slice(0, 40);
    listing.latitude = parseCoord(fields.latitude);
    listing.longitude = parseCoord(fields.longitude);
    listing.status = ListingStatus.PENDING;
    listing.reviewedAt = null;
    listing.reviewedBy = null;
    const saved = await this.listings.save(listing);
    await this.setCatalogActive(saved, false);
    await this.notifyNewPost(saved);
    return saved;
  }

  async addPost(input: {
    userId: string;
    category: string;
    title: string;
    mobileNumber?: string | null;
    fields: Record<string, string>;
    photoUrls: string[];
    catalogId?: string | null;
  }) {
    await this.platformServices.assertEnabled(input.category);
    await this.assertCategoryAvailable(
      input.userId,
      input.category,
      input.fields.vehicleNumber,
    );
    const listing = await this.listings.save(
      this.listings.create({
        userId: input.userId,
        category: input.category,
        title: input.title,
        mobileNumber: input.mobileNumber ?? null,
        fields: input.fields,
        photoUrls: input.photoUrls,
        catalogId: input.catalogId ?? null,
        status: ListingStatus.PENDING,
        latitude: parseCoord(input.fields.latitude),
        longitude: parseCoord(input.fields.longitude),
      }),
    );
    await this.notifyNewPost(listing);
    return listing;
  }

  async listNearby(query: { category?: string; lat?: number; lng?: number; city?: string; radiusKm?: number; q?: string }) {
    if (query.category && query.category !== 'all' && !(await this.platformServices.isEnabled(query.category))) {
      return [];
    }
    const needle = (query.q ?? '').trim().slice(0, 60);
    let rows: VendorListing[];
    if (needle) {
      const like = `%${needle.replace(/[%_\\]/g, '\\$&')}%`;
      const fields = needle.length < 3 ? SEARCH_NAME_FIELDS : SEARCH_TEXT_FIELDS;
      const textMatch = [
        `listing.title ILIKE :q ESCAPE '\\'`,
        `REPLACE(listing.category, '-', ' ') ILIKE :q ESCAPE '\\'`,
        ...fields.map((field) => `listing.fields->>'${field}' ILIKE :q ESCAPE '\\'`),
      ].join(' OR ');
      const qb = this.listings
        .createQueryBuilder('listing')
        .where('listing.status = :status', { status: ListingStatus.ACCEPTED })
        .andWhere('listing.deletedAt IS NULL')
        .andWhere(`(${textMatch})`, { q: like });
      if (query.category && query.category !== 'all') {
        qb.andWhere('listing.category = :category', { category: query.category });
      }
      rows = await qb.orderBy('listing.createdAt', 'DESC').take(80).getMany();
      rows = rows.filter((row) => listingVisibleMatch(row, needle));
      rows.sort((a, b) => listingSearchRank(a, needle) - listingSearchRank(b, needle));
    } else {
      const where: { status: ListingStatus; category?: string } = { status: ListingStatus.ACCEPTED };
      if (query.category && query.category !== 'all') where.category = query.category;
      rows = await this.listings.find({ where, order: { createdAt: 'DESC' }, take: 200 });
    }
    const enabled = await this.platformServices.enabledSlugs();
    const hidden = new Set([
      ...(await this.users.idsWithStatus(rows.map((row) => row.userId), UserStatus.SUSPENDED)),
      ...(await this.users.idsWithStatus(rows.map((row) => row.userId), UserStatus.INACTIVE)),
    ]);
    const visible = rows.filter((row) => !hidden.has(row.userId) && enabled.has(row.category));
    const validCoords =
      query.lat != null &&
      query.lng != null &&
      Number.isFinite(query.lat) &&
      Number.isFinite(query.lng) &&
      !(Math.abs(query.lat) < 0.0001 && Math.abs(query.lng) < 0.0001);
    const lat = validCoords ? (query.lat as number) : null;
    const lng = validCoords ? (query.lng as number) : null;
    const cityNeedle = (query.city ?? '').trim();
    const radiusKm =
      query.radiusKm != null && Number.isFinite(query.radiusKm) && query.radiusKm > 0
        ? Math.min(query.radiusKm, 250)
        : 50;

    let originLat = lat;
    let originLng = lng;
    if ((originLat == null || originLng == null) && cityNeedle && !needle) {
      const geo = await geocodeIndiaAddress(cityNeedle);
      if (geo) {
        originLat = geo.lat;
        originLng = geo.lng;
      }
    }
    const filterByLocation = !needle && ((originLat != null && originLng != null) || Boolean(cityNeedle));

    const matched: { row: VendorListing; distanceKm: number | null }[] = [];
    for (const row of visible) {
      const pin = await this.listingPin(row);
      let distanceKm: number | null = null;
      if (originLat != null && originLng != null && pin) {
        distanceKm = haversineKm(originLat, originLng, pin.lat, pin.lng);
      }
      if (filterByLocation) {
        if (originLat != null && originLng != null) {
          if (distanceKm != null) {
            if (distanceKm > radiusKm) continue;
          } else if (!cityNeedle || !this.listingMatchesPlace(row, cityNeedle)) {
            continue;
          }
        } else if (cityNeedle && !this.listingMatchesPlace(row, cityNeedle)) {
          continue;
        }
      }
      matched.push({ row, distanceKm });
    }
    matched.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    const reviewStats = await this.reviewStatsForListings(matched.map((item) => item.row.id));
    return matched.map((item) => this.toPost(item.row, item.distanceKm, false, reviewStats.get(item.row.id)));
  }

  private listingMatchesPlace(row: VendorListing, placeQuery: string) {
    const broad = new Set(['india', 'telangana', 'andhra pradesh', 'karnataka', 'tamil nadu', 'maharashtra', 'kerala', 'delhi']);
    const rawParts = placeQuery
      .split(',')
      .map((part) => part.trim().toLowerCase())
      .filter((part) => part.length >= 3);
    const specific = rawParts.filter((part) => !broad.has(part));
    const tokens = specific.length ? specific : rawParts;
    if (!tokens.length) return true;
    const fields = row.fields ?? {};
    const haystack = [fields.city, fields.area, fields.district, fields.location, fields.address, fields.street, fields.destinations]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return tokens.some((token) => haystack.includes(token));
  }

  async listMine(userId: string, category?: string, lat?: number, lng?: number) {
    const me = await this.users.getOrFail(userId);
    const digits = normalizeMobile(me.phone);
    const qb = this.listings
      .createQueryBuilder('listing')
      .innerJoin(User, 'owner', 'owner.id = listing.userId')
      .where("RIGHT(REGEXP_REPLACE(COALESCE(owner.phone, ''), '[^0-9]', '', 'g'), 10) = :digits", { digits: digits || '__none__' })
      .andWhere('listing.deletedAt IS NULL')
      .orderBy('listing.createdAt', 'DESC');
    if (category && category !== 'all') {
      qb.andWhere('listing.category = :category', { category });
    }
    const rows = await qb.getMany();
    for (let index = 0; index < rows.length; index += 1) {
      rows[index] = await this.ensurePublicTransportScheduleVehicle(rows[index]);
    }
    const hold = vendorHeld(me.status);
    const originLat = Number.isFinite(lat) ? lat : undefined;
    const originLng = Number.isFinite(lng) ? lng : undefined;
    const posts = [];
    for (const row of rows) {
      try {
        const pin = await this.listingPin(row);
        const distanceKm =
          originLat != null && originLng != null && pin
            ? haversineKm(originLat, originLng, pin.lat, pin.lng)
            : null;
        posts.push(this.toPost(row, distanceKm, hold));
      } catch {
        // skip broken rows
      }
    }
    return posts;
  }

  async claimedCategories(userId: string) {
    const rows = await this.ownerActiveListings(userId);
    return [...new Set(rows.map((row) => row.category))];
  }

  async assertCategoryAvailable(
    userId: string,
    category: string,
    vehicleNumber?: string,
  ) {
    const existing = (await this.ownerActiveListings(userId)).filter(
      (row) => row.category === category,
    );
    if (['public-transport', 'goods-transport'].includes(category)) {
      const normalizedNumber = vehicleNumber?.replace(/[\s-]/g, '').toUpperCase();
      if (!normalizedNumber) {
        throw new BadRequestException('Enter the vehicle registration number.');
      }
      if (
        existing.some(
          (row) =>
            row.fields?.vehicleNumber?.replace(/[\s-]/g, '').toUpperCase() ===
            normalizedNumber,
        )
      ) {
        throw new BadRequestException(
          'This vehicle is already submitted or registered.',
        );
      }
      return;
    }
    const normalizedNumber = vehicleNumber?.replace(/[\s-]/g, '').toUpperCase();
    if (
      normalizedNumber &&
      existing.some(
        (row) =>
          row.fields?.vehicleNumber?.replace(/[\s-]/g, '').toUpperCase() ===
          normalizedNumber,
      )
    ) {
      throw new BadRequestException(
        'This vehicle is already submitted or registered.',
      );
    }
    // Multi-service registration is allowed: vendors can register multiple services
    // across categories and add additional listings within the same category (e.g. cabs).
  }

  private async ownerActiveListings(userId: string) {
    const me = await this.users.getOrFail(userId);
    const digits = normalizeMobile(me.phone);
    const qb = this.listings
      .createQueryBuilder('listing')
      .innerJoin(User, 'owner', 'owner.id = listing.userId')
      .where('listing.deletedAt IS NULL')
      .andWhere('listing.status IN (:...statuses)', {
        statuses: [ListingStatus.PENDING, ListingStatus.ACCEPTED],
      });
    if (digits) {
      qb.andWhere(
        "(listing.userId = :userId OR RIGHT(REGEXP_REPLACE(COALESCE(owner.phone, ''), '[^0-9]', '', 'g'), 10) = :digits)",
        { userId, digits },
      );
    } else {
      qb.andWhere('listing.userId = :userId', { userId });
    }
    return qb.getMany();
  }

  private async listingPin(row: VendorListing) {
    if (isUsableCoord(row.latitude, row.longitude)) {
      return { lat: row.latitude as number, lng: row.longitude as number };
    }
    const pin = await geocodeIndiaAddress(
      row.fields?.location,
      row.fields?.city,
      row.fields?.district,
      row.fields?.state,
    );
    if (!pin) return null;
    row.latitude = pin.lat;
    row.longitude = pin.lng;
    row.fields = {
      ...(row.fields ?? {}),
      latitude: String(pin.lat),
      longitude: String(pin.lng),
    };
    await this.listings.save(row);
    if (this.isStayCategory(row.category) && row.catalogId) {
      await this.listings.query(
        `UPDATE hotels SET latitude = $1, longitude = $2 WHERE id = $3 AND deleted_at IS NULL`,
        [pin.lat, pin.lng, row.catalogId],
      );
    }
    return pin;
  }

  async getOne(id: string, viewer?: { id?: string; role?: string } | null) {
    const row = await this.listings.findOne({ where: { id } });
    if (!row || row.deletedAt) throw new NotFoundException('Listing not found');
    const isOwner = Boolean(viewer?.id && viewer.id === row.userId);
    const isAdmin = isPanelRole(viewer?.role);
    if (row.status !== ListingStatus.ACCEPTED && !isOwner && !isAdmin) {
      throw new NotFoundException('Listing not found');
    }
    const owner = await this.users.findById(row.userId);
    const hold = owner ? vendorHeld(owner.status) : false;
    if (hold && !isOwner && !isAdmin) {
      throw new NotFoundException('Listing not found');
    }
    if (!isOwner && !isAdmin && !(await this.platformServices.isEnabled(row.category))) {
      throw new NotFoundException('Listing not found');
    }
    const reviewStats = (await this.reviewStatsForListings([row.id])).get(row.id);
    return {
      ...this.toDetail(row, hold, { includePhone: isOwner || isAdmin, reviewStats }),
      fields: isOwner ? row.fields : undefined,
      isOwner,
    };
  }

  async listAdmin(status?: string, category?: string, owner?: string) {
    const qb = this.listings
      .createQueryBuilder('listing')
      .innerJoin(User, 'owner', 'owner.id = listing.userId')
      .where('listing.deletedAt IS NULL')
      .orderBy('listing.createdAt', 'DESC')
      .take(200);
    if (status && status !== 'all') {
      qb.andWhere('listing.status = :status', { status: status.toUpperCase() });
    }
    if (category && category !== 'all') {
      qb.andWhere('listing.category = :category', { category });
    }
    if (owner === 'active') {
      qb.andWhere('owner.status = :activeOwner', { activeOwner: UserStatus.ACTIVE });
    }
    const rows = await qb.getMany();
    const held = new Set([
      ...(await this.users.idsWithStatus(rows.map((row) => row.userId), UserStatus.INACTIVE)),
      ...(await this.users.idsWithStatus(rows.map((row) => row.userId), UserStatus.SUSPENDED)),
    ]);
    return rows.map((row) => this.toAdminListing(row, held.has(row.userId)));
  }

  async listForUser(userId: string) {
    const owner = await this.users.getOrFail(userId);
    const rows = await this.listings.find({ where: { userId }, order: { createdAt: 'DESC' } });
    return rows.map((row) => this.toAdminListing(row, vendorHeld(owner.status)));
  }

  async accept(id: string, adminId: string) {
    const row = await this.listings.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Listing not found');
    row.status = ListingStatus.ACCEPTED;
    row.reviewedAt = new Date();
    row.reviewedBy = adminId;
    if (this.isStayCategory(row.category)) {
      row.catalogId = await this.syncHotelCatalog(row);
    } else {
      row.catalogId = await this.syncNonHotelCatalog(row);
    }
    await this.listings.save(row);
    const owner = await this.users.getOrFail(row.userId);
    if (owner.status === UserStatus.PENDING_VERIFICATION || owner.status === UserStatus.INACTIVE) {
      await this.users.setStatus(row.userId, UserStatus.ACTIVE);
    }
    return this.toPost(row);
  }

  async reject(id: string, adminId: string) {
    const row = await this.listings.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Listing not found');
    row.status = ListingStatus.REJECTED;
    row.reviewedAt = new Date();
    row.reviewedBy = adminId;
    await this.listings.save(row);
    await this.setCatalogActive(row, false);
    return this.toPost(row);
  }

  private async setCatalogActive(row: VendorListing, isActive: boolean) {
    if (this.isStayCategory(row.category) && row.catalogId) {
      await this.dataSource.getRepository(Hotel).update({ id: row.catalogId }, { isActive });
      return;
    }
    if (row.category === 'tours' && row.catalogId) {
      await this.dataSource.getRepository(Tour).update({ id: row.catalogId }, { isActive });
      return;
    }
    if ((row.category === 'cabs' || row.category === 'public-transport')) {
      const ids = this.vehicleIdsForListing(row);
      if (ids.length) {
        await this.dataSource
          .getRepository(Vehicle)
          .createQueryBuilder()
          .update(Vehicle)
          .set({ isActive })
          .whereInIds(ids)
          .execute();
      }
      return;
    }
    if (HOME_CATEGORY[row.category] && row.catalogId) {
      await this.dataSource.getRepository(HomeService).update({ id: row.catalogId }, { isActive });
    }
  }

  private vehicleIdsForListing(row: VendorListing): string[] {
    const ids = new Set<string>();
    if (row.catalogId) ids.add(row.catalogId);
    const raw = row.fields?.scheduleVehicleIds;
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === 'string' && id) ids.add(id);
          }
        }
      } catch {
        // ignore invalid json
      }
    }
    return [...ids];
  }

  private async syncNonHotelCatalog(row: VendorListing): Promise<string | null> {
    if (!row.catalogId) {
      return this.createCatalog(row);
    }
    const fields = row.fields ?? {};
    const { city, locationLabel } = this.resolveListingLocation(row);

    if (row.category === 'tours') {
      const tourRepo = this.dataSource.getRepository(Tour);
      const tour = await tourRepo.findOne({ where: { id: row.catalogId } });
      if (!tour) return this.createCatalog(row);
      const fallbackPrice = this.parseAmount(tour.pricePerPerson) ?? 0;
      const tourInput = this.buildTourCatalogInput(row, city, locationLabel, fallbackPrice);
      tour.name = tourInput.name;
      tour.description = tourInput.description;
      tour.destination = tourInput.destination;
      tour.city = tourInput.city;
      tour.durationDays = tourInput.durationDays;
      tour.durationHours = tourInput.durationHours;
      if (tourInput.pricePerPerson > 0) tour.pricePerPerson = tourInput.pricePerPerson.toFixed(2);
      tour.groupSize = tourInput.groupSize;
      if (row.photoUrls?.[0]) tour.coverImageUrl = row.photoUrls[0].slice(0, 500);
      tour.highlights = tourInput.highlights;
      tour.isActive = true;
      await tourRepo.save(tour);
      return tour.id;
    }

    if (row.category === 'cabs' || row.category === 'public-transport') {
      const ids = this.vehicleIdsForListing(row);
      if (ids.length) {
        const vehicleRepo = this.dataSource.getRepository(Vehicle);
        await vehicleRepo
          .createQueryBuilder()
          .update(Vehicle)
          .set({ isActive: true })
          .whereInIds(ids)
          .execute();
        if (row.category === 'cabs' && row.catalogId) {
          const perKm = this.parseAmount(fields.price) ?? 0;
          const seats = this.parseBoundedInt(fields.seats, 0, 1, 100);
          const primary = await vehicleRepo.findOne({ where: { id: row.catalogId } });
          if (primary) {
            if (perKm > 0) primary.perKmRate = perKm.toFixed(2);
            if (seats > 0) primary.seats = seats;
            primary.isActive = true;
            await vehicleRepo.save(primary);
          }
        }
      }
      return row.catalogId;
    }

    if (HOME_CATEGORY[row.category]) {
      const serviceRepo = this.dataSource.getRepository(HomeService);
      const service = await serviceRepo.findOne({ where: { id: row.catalogId } });
      if (!service) return this.createCatalog(row);
      const basePrice = this.numericPrice(row);
      service.name = (row.title || 'Service').trim().slice(0, 120) || 'Service';
      service.category = (HOME_CATEGORY[row.category] ?? row.category).slice(0, 80);
      service.city = city.slice(0, 120);
      if (basePrice != null && basePrice > 0) service.basePrice = Math.min(basePrice, 99999999.99).toFixed(2);
      service.durationMinutes = fields.priceUnit === 'PER_HOUR' ? 60 : 90;
      if (row.photoUrls?.[0]) service.coverImageUrl = row.photoUrls[0].slice(0, 500);
      service.isActive = true;
      await serviceRepo.save(service);
      return service.id;
    }

    return row.catalogId;
  }

  private isStayCategory(category: string) {
    return category === 'hotels' || category === 'homestay' || category === 'homestays';
  }

  private async syncHotelCatalog(row: VendorListing): Promise<string> {
    const fields = row.fields ?? {};
    const hotelRepo = this.dataSource.getRepository(Hotel);
    const roomRepo = this.dataSource.getRepository(HotelRoomType);
    const location = fields.location || row.title;
    const parts = location.split(',').map((part) => part.trim()).filter(Boolean);
    const state = fields.state?.trim() || (parts.length > 1 ? parts[parts.length - 1] : 'India');
    const city = fields.city?.trim() || fields.district?.trim() || (parts.length > 1 ? parts[parts.length - 2] : parts[0] || location);
    const priceUnit = fields.priceUnit === 'PER_DAY' ? 'PER_DAY' : 'PER_ROOM';
    const parsedRooms = parseRoomRates(fields.roomRates);
    const fallbackPrice = Number(String(fields.price || '').replace(/[^\d.]/g, '')) || 0;
    const roomRows = parsedRooms.length
      ? parsedRooms
      : [
          {
            name: fields.roomType || 'Standard Room',
            price: Number.isFinite(fallbackPrice) ? fallbackPrice : 0,
            occupancy: parseMaxGuestsValue(fields.maxGuests, 2),
            total: 1,
          },
        ];

    const extras = [
      fields.roomFeatures,
      fields.facilities,
      fields.suitableFor,
      fields.bookingMode,
      fields.cancellation,
      fields.meals,
      fields.houseRules,
    ]
      .flatMap((value) => (value ? value.split(',').map((part) => part.trim()).filter(Boolean) : []))
      .filter((item, index, list) => list.indexOf(item) === index);

    let hotel = row.catalogId ? await hotelRepo.findOne({ where: { id: row.catalogId } }) : null;
    if (!hotel) {
      hotel = await hotelRepo.save(
        hotelRepo.create({
          partnerId: row.userId,
          name: fields.hotelName?.trim() || row.title,
          slug: `${slugify(fields.hotelName?.trim() || row.title)}-${Date.now().toString(36)}`,
          description: fields.description?.trim() || `${fields.hotelType || 'Hotel'} in ${location}`,
          city,
          state,
          country: 'India',
          address: location,
          latitude: row.latitude ?? 0,
          longitude: row.longitude ?? 0,
          starRating: 3,
          coverImageUrl: row.photoUrls?.[0] || '/banners/hotels.jpg',
          imageUrls: row.photoUrls ?? [],
          amenities: extras.length ? extras : [fields.hotelType || 'Hotel', fields.roomType || 'Standard'],
          isActive: true,
          contactPhone: row.mobileNumber ?? null,
          hotelType: fields.hotelType || 'Hotel',
          checkInTime: fields.checkInTime || '12:00',
          checkOutTime: fields.checkOutTime || '11:00',
          priceUnit,
        }),
      );
    } else {
      hotel.name = fields.hotelName?.trim() || row.title;
      hotel.description = fields.description?.trim() || hotel.description;
      hotel.city = city;
      hotel.state = state;
      hotel.address = location;
      if (row.latitude != null) hotel.latitude = row.latitude;
      if (row.longitude != null) hotel.longitude = row.longitude;
      if (row.photoUrls?.length) {
        hotel.coverImageUrl = row.photoUrls[0];
        hotel.imageUrls = row.photoUrls;
      }
      if (extras.length) hotel.amenities = extras;
      hotel.contactPhone = row.mobileNumber ?? hotel.contactPhone;
      hotel.hotelType = fields.hotelType || hotel.hotelType;
      hotel.checkInTime = fields.checkInTime || hotel.checkInTime;
      hotel.checkOutTime = fields.checkOutTime || hotel.checkOutTime;
      hotel.priceUnit = priceUnit;
      hotel.isActive = true;
      await hotelRepo.save(hotel);
    }

    const existingRooms = await roomRepo.find({ where: { hotelId: hotel.id } });
    const existingByName = new Map(existingRooms.map((r) => [r.name.trim().toLowerCase(), r]));
    const keepIds = new Set<string>();
    const toSave: HotelRoomType[] = [];

    for (const room of roomRows) {
      const existing = existingByName.get(room.name.trim().toLowerCase());
      if (existing) {
        existing.name = room.name;
        existing.maxGuests = room.occupancy;
        existing.pricePerNight = room.price.toFixed(2);
        existing.totalRooms = room.total;
        existing.description = priceUnit === 'PER_DAY' ? 'Priced per day' : 'Priced per night';
        if (extras.length) existing.amenities = extras;
        if (row.photoUrls?.[0]) existing.imageUrl = row.photoUrls[0];
        keepIds.add(existing.id);
        toSave.push(existing);
      } else {
        toSave.push(
          roomRepo.create({
            hotelId: hotel.id,
            name: room.name,
            description: priceUnit === 'PER_DAY' ? 'Priced per day' : 'Priced per night',
            maxGuests: room.occupancy,
            pricePerNight: room.price.toFixed(2),
            totalRooms: room.total,
            amenities: extras.length ? extras : [room.name],
            imageUrl: row.photoUrls?.[0] ?? null,
          }),
        );
      }
    }
    if (toSave.length) {
      await roomRepo.save(toSave);
    }
    const staleIds = existingRooms.filter((r) => !keepIds.has(r.id)).map((r) => r.id);
    if (staleIds.length) {
      await roomRepo.delete(staleIds);
    }
    return hotel.id;
  }

  private parseAmount(raw: unknown): number | null {
    const cleaned = String(raw ?? '').replace(/,/g, '');
    const match = cleaned.match(/\d+(?:\.\d+)?/);
    if (!match) return null;
    const value = Number(match[0]);
    return Number.isFinite(value) && value >= 0 ? Math.min(value, 99999999.99) : null;
  }

  private parseBoundedInt(raw: unknown, fallback: number, min = 1, max = 10000): number {
    const matches = String(raw ?? '')
      .replace(/,/g, '')
      .match(/\d+/g);
    if (!matches?.length) return fallback;
    const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n >= min);
    if (!nums.length) return fallback;
    return Math.min(max, Math.max(min, Math.round(nums[0])));
  }

  private resolveListingLocation(row: VendorListing) {
    const fields = row.fields ?? {};
    const city = (
      fields.city ||
      fields.location
        ?.split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .slice(-2, -1)[0] ||
      'Hyderabad'
    )
      .trim()
      .slice(0, 120) || 'Hyderabad';
    const locationLabel = fields.location || [fields.area, city, fields.state].filter(Boolean).join(', ');
    return { city, locationLabel };
  }

  private buildTourCatalogInput(
    row: VendorListing,
    city: string,
    locationLabel: string,
    fallbackPrice = 0,
  ) {
    const fields = row.fields ?? {};
    const durationValue = String(fields.duration || fields.tripDuration || '');
    const durationCount = this.parseBoundedInt(durationValue, 1, 1, 3650);
    const isHourlyDuration = /hours?/i.test(durationValue);
    const durationHours = isHourlyDuration ? durationCount : null;
    const durationDays = isHourlyDuration
      ? 1
      : /weeks?/i.test(durationValue)
        ? Math.min(3650, durationCount * 7)
        : durationCount;
    const groupNums =
      String(fields.maxGroupSize || fields.groupSize || '')
        .replace(/,/g, '')
        .match(/\d+/g)
        ?.map(Number)
        .filter((n) => Number.isFinite(n) && n > 0) ?? [];
    const groupSize = groupNums.length ? Math.min(10000, Math.max(1, Math.round(Math.max(...groupNums)))) : 10;
    const pricePerPerson =
      this.parseAmount(fields.price) ??
      this.parseAmount(fields.priceFrom) ??
      (Number.isFinite(fallbackPrice) && fallbackPrice >= 0 ? Math.min(fallbackPrice, 99999999.99) : 0);
    const name = (fields.packageName || fields.shopName || row.title || 'Tour package').trim().slice(0, 180) || 'Tour package';
    const destination = (fields.destinations?.split(',')[0]?.trim() || city || 'Hyderabad').slice(0, 120);
    const description =
      [fields.inclusions, fields.travelType, fields.description, locationLabel].filter(Boolean).join(' · ').trim() || name;
    const coverImageUrl = (row.photoUrls?.[0] || '/categories/tours.png').trim().slice(0, 500) || '/categories/tours.png';
    const highlights = (fields.inclusions || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    return {
      name,
      description,
      destination,
      city: city.slice(0, 120),
      durationDays,
      durationHours,
      pricePerPerson,
      groupSize,
      coverImageUrl,
      highlights,
    };
  }

  private async createCatalog(row: VendorListing) {
    const fields = row.fields ?? {};
    const { city, locationLabel } = this.resolveListingLocation(row);
    const user = await this.users.getOrFail(row.userId);

    if (row.category === 'cabs') {
      const definitions = this.cabScheduleVehicleDefinitions(fields);
      const vehicleIds: string[] = [];
      for (const [index, definition] of definitions.entries()) {
        const vehicle = await this.cabs.create(row.userId, {
          name: definition.name,
          category: definition.category,
          registrationNumber:
            fields.vehicleNumber ||
            `TEMP-${Date.now().toString(36)}-${index}`,
          color: 'White',
          seats: definition.seats,
          baseFare: 0,
          perKmRate: definition.perKmRate,
          imageUrl: row.photoUrls?.[0],
        });
        vehicleIds.push(vehicle.id);
      }
      fields.scheduleVehicleIds = JSON.stringify(vehicleIds);
      row.fields = { ...fields };
      return vehicleIds[0];
    }
    if (row.category === 'public-transport') {
      const vehicle = await this.createPublicTransportScheduleVehicle(row);
      fields.scheduleVehicleIds = JSON.stringify([vehicle.id]);
      row.fields = { ...fields };
    }
    if (row.category === 'tours') {
      const tour = await this.tours.create(row.userId, this.buildTourCatalogInput(row, city, locationLabel));
      return tour.id;
    }
    if (HOME_CATEGORY[row.category]) {
      const basePrice = this.numericPrice(row);
      if (basePrice != null) {
        const service = await this.homeServices.create(row.userId, {
          name: (row.title || 'Service').trim().slice(0, 120) || 'Service',
          category: (HOME_CATEGORY[row.category] ?? row.category).slice(0, 80),
          description: [
            `Listed by ${user.fullName}`,
            locationLabel,
            fields.shopName,
            fields.serviceName,
            fields.gender,
            fields.cleaningType,
            fields.acType,
            fields.brand,
            fields.paintingType,
            fields.applianceType,
            fields.material,
            fields.serviceFor,
            fields.serviceType,
            fields.vehicleType,
            fields.loadCapacity,
            fields.workType,
            fields.specialization,
            fields.priceUnit?.replaceAll('_', ' '),
          ]
            .filter(Boolean)
            .join(' · ') || row.title || 'Service',
          basePrice: Math.min(basePrice, 99999999.99),
          durationMinutes: fields.priceUnit === 'PER_HOUR' ? 60 : 90,
          city: city.slice(0, 120),
          coverImageUrl: (row.photoUrls?.[0] || `/categories/${row.category}.png`).slice(0, 500),
        });
        return service.id;
      }
    }
    return row.catalogId;
  }

  private async reviewStatsForListings(ids: string[]): Promise<Map<string, { rating: number; reviewCount: number }>> {
    const out = new Map<string, { rating: number; reviewCount: number }>();
    if (!ids.length) return out;
    try {
      const rows = await this.dataSource
        .getRepository(BookingReview)
        .createQueryBuilder('review')
        .select('review.listingId', 'listingId')
        .addSelect('AVG(review.rating)', 'avg')
        .addSelect('COUNT(review.id)', 'cnt')
        .where('review.listingId IN (:...ids)', { ids })
        .groupBy('review.listingId')
        .getRawMany<{ listingId: string; avg: string; cnt: string }>();
      for (const row of rows) {
        if (!row.listingId) continue;
        const reviewCount = Number(row.cnt) || 0;
        const rating = reviewCount > 0 ? Number(Number(row.avg).toFixed(1)) : 0;
        out.set(row.listingId, { rating, reviewCount });
      }
    } catch {
      // Leave stats empty if review table/repo is unavailable.
    }
    return out;
  }

  private toPost(
    row: VendorListing,
    distanceKm: number | null = null,
    hold = false,
    reviewStats?: { rating: number; reviewCount: number },
  ) {
    const fields = row.fields ?? {};
    let scheduleVehicleIds: string[] = [];
    if (fields.scheduleVehicleIds) {
      try {
        const parsed: unknown = JSON.parse(fields.scheduleVehicleIds);
        if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== 'string')) {
          throw new Error('Expected an array of vehicle IDs.');
        }
        scheduleVehicleIds = parsed.filter(
          (id): id is string => typeof id === 'string',
        );
      } catch {
        throw new InternalServerErrorException(
          'Stored schedule vehicle references are invalid.',
        );
      }
    }
    const location =
      fields.location ||
      fields.destinations ||
      [fields.area, fields.city, fields.state].filter(Boolean).join(', ') ||
      '';
    return {
      id: row.id,
      catalogId: row.catalogId,
      scheduleVehicleIds,
      categoryId: row.category,
      category: LABELS[row.category] ?? row.category,
      title: row.title,
      vendor: fields.listedBy || row.title,
      location,
      image: row.photoUrls?.[0] || `/categories/${row.category}.png`,
      photoUrls: row.photoUrls ?? [],
      href: vendorListingCanonicalPath(row),
      canonicalPath: vendorListingCanonicalPath(row),
      status: hold && row.status === ListingStatus.ACCEPTED ? 'HOLD' : row.status ?? ListingStatus.PENDING,
      latitude: row.latitude,
      longitude: row.longitude,
      updatedAt: row.updatedAt,
      distanceKm: distanceKm != null ? Number(distanceKm.toFixed(1)) : null,
      createdAt: row.createdAt,
      priceLabel: this.priceLabel(row),
      unitPrice: this.numericPrice(row),
      priceUnit: fields.priceUnit || '',
      bookable: !hold && row.status === ListingStatus.ACCEPTED && (this.numericPrice(row) ?? 0) > 0,
      eyebrow: this.eyebrow(row, distanceKm),
      vehicleType: fields.vehicleType || '',
      vehicleTypes: fields.vehicleTypes || '',
      transmission: fields.transmission || '',
      experienceYears: fields.experienceYears || '',
      serviceType: fields.serviceType || '',
      loadCapacity: fields.loadCapacity || '',
      rating: reviewStats?.rating ?? 0,
      reviewCount: reviewStats?.reviewCount ?? 0,
      stayKind:
        String(fields.stayKind || '').toLowerCase() === 'homestay' || String(fields.hotelType || '').toLowerCase() === 'homestay'
          ? 'homestay'
          : 'hotel',
    };
  }

  private cabScheduleVehicleDefinitions(fields: Record<string, string>) {
    type Definition = {
      name: string;
      category: string;
      seats: number;
      perKmRate: number;
    };
    if (fields.vehicleScheduleDetails) {
      let submitted: unknown;
      try {
        submitted = JSON.parse(fields.vehicleScheduleDetails);
      } catch {
        throw new BadRequestException('Cab vehicle details are invalid.');
      }
      if (!Array.isArray(submitted) || !submitted.length) {
        throw new BadRequestException('Select at least one cab vehicle type.');
      }
      return submitted.map((item): Definition => {
        if (!item || typeof item !== 'object') {
          throw new BadRequestException('Cab vehicle details are invalid.');
        }
        const detail = item as Record<string, unknown>;
        const name = typeof detail.name === 'string' ? detail.name.trim() : '';
        const seats = Number(detail.seats);
        const perKmRate = Number(detail.perKmRate);
        if (!name || !Number.isInteger(seats) || seats < 1 || !Number.isFinite(perKmRate) || perKmRate <= 0) {
          throw new BadRequestException('Cab vehicle details are invalid.');
        }
        return {
          name,
          category: this.cabVehicleCategory(name),
          seats,
          perKmRate,
        };
      });
    }
    const seats = Number(fields.seats);
    return [{
      name: fields.shopName || fields.vehicleModel || fields.driverName || fields.cabType || 'Cab',
      category: this.cabVehicleCategory(fields.cabType || ''),
      seats: Number.isFinite(seats) && seats > 0 ? seats : 4,
      perKmRate: Number(fields.price) || 0,
    }];
  }

  private cabVehicleCategory(name: string) {
    const normalized = name.toLowerCase();
    if (normalized.includes('auto')) return 'auto';
    if (
      normalized.includes('tempo') ||
      normalized.includes('traveller') ||
      normalized.includes('van') ||
      normalized.includes('bus')
    ) return 'van';
    return 'car';
  }

  private publicTransportCabCategory(vehicleType: string) {
    const normalized = vehicleType.trim().toLowerCase();
    if (normalized.includes('auto')) return 'auto';
    if (normalized.includes('van') || normalized.includes('bus')) return 'van';
    return 'car';
  }

  private async ensurePublicTransportScheduleVehicle(row: VendorListing) {
    if (
      row.category !== 'public-transport' ||
      row.status !== ListingStatus.ACCEPTED ||
      row.fields?.scheduleVehicleIds
    ) {
      return row;
    }

    return this.dataSource.transaction(async (manager) => {
      const lockedListing = await manager.getRepository(VendorListing).findOne({
        where: { id: row.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !lockedListing ||
        lockedListing.status !== ListingStatus.ACCEPTED ||
        lockedListing.fields?.scheduleVehicleIds
      ) {
        return lockedListing ?? row;
      }

      const registrationNumber = lockedListing.fields.vehicleNumber || '';
      const category = this.publicTransportCabCategory(
        lockedListing.fields.vehicleType || '',
      );
      const existingVehicles = await this.cabs.listByPartner(lockedListing.userId);
      const existingVehicle = existingVehicles.find(
        (vehicle) =>
          vehicle.isActive &&
          !vehicle.deletedAt &&
          vehicle.category === category &&
          vehicle.registrationNumber.replace(/[\s-]/g, '').toUpperCase() ===
            registrationNumber.replace(/[\s-]/g, '').toUpperCase(),
      );
      const vehicle =
        existingVehicle || (await this.createPublicTransportScheduleVehicle(lockedListing));
      lockedListing.fields = {
        ...lockedListing.fields,
        scheduleVehicleIds: JSON.stringify([vehicle.id]),
      };
      return manager.getRepository(VendorListing).save(lockedListing);
    });
  }

  private createPublicTransportScheduleVehicle(row: VendorListing) {
    const fields = row.fields ?? {};
    return this.cabs.create(row.userId, {
      name:
        [fields.vehicleMake, fields.vehicleModel].filter(Boolean).join(' ') ||
        fields.vehicleType ||
        row.title,
      category: this.publicTransportCabCategory(fields.vehicleType || ''),
      registrationNumber: (fields.vehicleNumber || `TEMP-${Date.now().toString(36)}`).slice(0, 20),
      color: 'White',
      seats: Number(fields.seats) || 4,
      baseFare: 0,
      perKmRate: 0,
      imageUrl: row.photoUrls?.[0],
    });
  }

  async getBookable(id: string) {
    const row = await this.listings.findOne({ where: { id } });
    if (!row || row.deletedAt || row.status !== ListingStatus.ACCEPTED) {
      throw new NotFoundException('Listing is not available to book');
    }
    const owner = await this.users.findById(row.userId);
    if (owner && vendorHeld(owner.status)) {
      throw new NotFoundException('Listing is not available to book');
    }
    return row;
  }

  listingUnitPrice(row: VendorListing) {
    const amount = this.numericPrice(row);
    if (amount == null || amount <= 0) {
      throw new BadRequestException('This listing has no bookable price');
    }
    return amount;
  }

  private numericPrice(row: VendorListing) {
    const fields = row.fields ?? {};
    const raw = fields.price || fields.priceFrom || fields.feeFrom || fields.entryPrice || fields.visitCharge;
    const n = this.parseAmount(raw);
    return n != null && n > 0 ? n : null;
  }

  private unitWord(unit?: unknown) {
    const raw = String(unit ?? '')
      .trim()
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/^per\s+/, '');
    if (!raw) return '';
    if (raw === 'hour' || raw === 'hourly') return 'hourly';
    if (raw === 'day' || raw === 'daily') return 'daily';
    if (raw === 'night') return 'night';
    if (raw === 'km') return 'km';
    if (raw === 'person') return 'person';
    if (raw === 'room') return 'room';
    if (raw === 'visit') return 'visit';
    if (raw === 'service') return 'service';
    if (raw === 'seat') return 'seat';
    if (raw === 'trip') return 'trip';
    if (raw === 'order') return 'order';
    if (raw === 'tray') return 'tray';
    if (raw === 'shift') return 'shift';
    return raw;
  }

  private fieldLabel(category: string, key: string) {
    if (category === 'hotels' && (key === 'shopName' || key === 'hotelName')) return 'Hotel name';
    if (category === 'homestay' && (key === 'shopName' || key === 'hotelName')) return 'Homestay name';
    if (category === 'tours' && key === 'shopName') return 'Agency name';
    if (category === 'cabs' && key === 'shopName') return 'Cab service name';
    return FIELD_LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  }

  private showField(category: string, key: string, fields: Record<string, string>) {
    if ((category === 'hotels' || category === 'homestay') && key === 'shopName' && fields.hotelName) return false;
    return true;
  }

  private priceLabel(row: VendorListing) {
    const fields = row.fields ?? {};
    const amount = fields.price || fields.priceFrom || fields.feeFrom || fields.perKm || fields.entryPrice;
    if (!amount) return '';
    const n = Number(amount);
    const formatted = Number.isFinite(n)
      ? `₹${n.toLocaleString('en-IN')}`
      : `₹${amount}`;
    if (row.category === 'tours') return `${formatted} person`;
    if (this.isStayCategory(row.category)) return `${formatted} ${this.unitWord(fields.priceUnit || 'night')}`;
    if (fields.perKm && !fields.price) return `${formatted} km`;
    const unit = this.unitWord(fields.priceUnit);
    return unit ? `${formatted} ${unit}` : formatted;
  }

  private eyebrow(row: VendorListing, distanceKm: number | null) {
    const fields = row.fields ?? {};
    if (row.category === 'tours') {
      return [fields.duration, fields.city || fields.destinations].filter(Boolean).join(' · ') || 'Tour';
    }
    if (distanceKm != null) return `${Number(distanceKm.toFixed(1))} km`;
    return fields.city || fields.area || LABELS[row.category] || row.category;
  }

  private toAdminListing(row: VendorListing, hold = false) {
    const fields = row.fields ?? {};
    const skip = new Set(['listedBy', 'latitude', 'longitude']);
    const details = Object.entries(fields)
      .filter(([key, value]) => Boolean(value) && !skip.has(key) && this.showField(row.category, key, fields))
      .map(([key, value]) => ({
        key,
        label: this.fieldLabel(row.category, key),
        value,
      }));
    if (row.latitude != null && row.longitude != null) {
      details.push({ key: 'coords', label: 'Map pin', value: `${row.latitude}, ${row.longitude}` });
    }
    return {
      ...this.toPost(row, null, hold),
      userId: row.userId,
      mobileNumber: row.mobileNumber,
      ownerName: fields.listedBy || fields.ownerName || fields.driverName || '',
      photoUrls: row.photoUrls ?? [],
      documents: {
        license: fields.licenseDocument || null,
        rc: fields.rcDocument || null,
        insurance: fields.insuranceDocument || null,
        puc: fields.pucDocument || null,
        permit: fields.permitDocument || null,
      },
      details,
      description: fields.description || '',
      createdAt: row.createdAt,
    };
  }

  private toDetail(
    row: VendorListing,
    hold = false,
    options?: { includePhone?: boolean; reviewStats?: { rating: number; reviewCount: number } },
  ) {
    const fields = row.fields ?? {};
    const hidePhone = !(options?.includePhone ?? false);
    const hidden = new Set([
      'listedBy',
      'latitude',
      'longitude',
      'phone',
      'location',
      'licenseDocument',
      'rcDocument',
      'insuranceDocument',
      'pucDocument',
      'permitDocument',
      'serviceLocations',
      ...(hidePhone ? ['mobileNumber', 'driverMobile', 'whatsapp', 'idDocument'] : []),
    ]);
    const details = Object.entries(fields)
      .filter(([key, value]) => value && !hidden.has(key) && this.showField(row.category, key, fields))
      .map(([key, value]) => ({
        key,
        label: this.fieldLabel(row.category, key),
        value,
      }));
    return {
      ...this.toPost(row, null, hold, options?.reviewStats),
      mobileNumber: hidePhone ? null : row.mobileNumber,
      photoUrls: row.photoUrls ?? [],
      details,
      description: fields.description || '',
      price: fields.price || fields.priceFrom || fields.feeFrom || '',
      priceUnit: fields.priceUnit || '',
      catalogId: row.catalogId,
      partnerId: row.userId,
      unitPrice: this.numericPrice(row),
      bookable: !hold && row.status === ListingStatus.ACCEPTED && (this.numericPrice(row) ?? 0) > 0,
    };
  }

  private async notifyNewPost(listing: VendorListing) {
    try {
      await this.notes.notifyAdmins(
        NotificationType.SYSTEM,
        'New vendor post',
        `${listing.title} (${listing.category}) is waiting for review`,
        {
          href: `/admin/vendors/${listing.userId}?from=pending&listingId=${listing.id}`,
          userId: listing.userId,
          listingId: listing.id,
          category: listing.category,
        },
      );
    } catch {
      // Listing is already saved — do not fail the submit if notify fails.
    }
  }
}
