import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tour } from './entities/tour.entity';
import { slugify } from '../../common/utils/slugify';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { IsNumber, IsOptional, IsString } from 'class-validator';

export class SearchTourDto extends PaginationDto {
  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  q?: string;
}

export class UpsertTourDto {
  @IsString()
  name!: string;

  @IsString()
  description!: string;

  @IsString()
  destination!: string;

  @IsString()
  city!: string;

  @IsNumber()
  durationDays!: number;

  @IsOptional()
  @IsNumber()
  durationHours?: number | null;

  @IsNumber()
  pricePerPerson!: number;

  @IsOptional()
  @IsNumber()
  groupSize?: number;

  @IsString()
  coverImageUrl!: string;

  @IsOptional()
  highlights?: string[];

  @IsOptional()
  itinerary?: string[];
}

@Injectable()
export class ToursService implements OnModuleInit {
  constructor(@InjectRepository(Tour) private readonly tours: Repository<Tour>) {}

  async onModuleInit() {
    await this.tours.query(`ALTER TABLE tours ADD COLUMN IF NOT EXISTS duration_hours integer`);
  }

  async search(query: SearchTourDto) {
    const qb = this.tours.createQueryBuilder('tour').where('tour.isActive = true').andWhere('tour.deletedAt IS NULL');
    if (query.city) {
      qb.andWhere('(tour.city ILIKE :city OR tour.destination ILIKE :city)', { city: `%${query.city}%` });
    }
    if (query.q) {
      qb.andWhere('(tour.name ILIKE :q OR tour.description ILIKE :q)', { q: `%${query.q}%` });
    }
    qb.orderBy('tour.averageRating', 'DESC');
    qb.skip((query.page - 1) * query.limit).take(query.limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async getBySlug(slug: string) {
    const tour = await this.tours.findOne({ where: { slug, isActive: true } });
    if (!tour) {
      throw new NotFoundException('Tour not found');
    }
    return tour;
  }

  async getById(id: string) {
    const tour = await this.tours.findOne({ where: { id } });
    if (!tour) {
      throw new NotFoundException('Tour not found');
    }
    return tour;
  }

  listByPartner(partnerId: string) {
    return this.tours.find({ where: { partnerId }, order: { createdAt: 'DESC' } });
  }

  create(partnerId: string, dto: UpsertTourDto) {
    const name = (dto.name || 'Tour package').trim().slice(0, 180) || 'Tour package';
    const baseSlug = (slugify(name) || 'tour').slice(0, 185);
    const city = (dto.city || 'Hyderabad').trim().slice(0, 120) || 'Hyderabad';
    const destination = (dto.destination || city).trim().slice(0, 120) || city;
    const description = (dto.description || name).trim() || name;
    const coverImageUrl = (dto.coverImageUrl || '/categories/tours.png').trim().slice(0, 500) || '/categories/tours.png';
    const rawPrice = Number(dto.pricePerPerson);
    const pricePerPerson = Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.min(rawPrice, 99999999.99) : 0;
    const durationDays = Number.isFinite(dto.durationDays) ? Math.min(3650, Math.max(1, Math.round(dto.durationDays))) : 1;
    const durationHours =
      dto.durationHours != null && Number.isFinite(dto.durationHours)
        ? Math.min(8760, Math.max(1, Math.round(dto.durationHours)))
        : null;
    const groupSize =
      dto.groupSize != null && Number.isFinite(dto.groupSize)
        ? Math.min(10000, Math.max(1, Math.round(dto.groupSize)))
        : 20;

    return this.tours.save(
      this.tours.create({
        ...dto,
        name,
        description,
        destination,
        city,
        coverImageUrl,
        durationDays,
        durationHours,
        partnerId,
        slug: `${baseSlug}-${Date.now().toString(36)}`,
        pricePerPerson: pricePerPerson.toFixed(2),
        groupSize,
        highlights: dto.highlights ?? [],
        itinerary: dto.itinerary ?? [],
        imageUrls: [],
      }),
    );
  }
}
