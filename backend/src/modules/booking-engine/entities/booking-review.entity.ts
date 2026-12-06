import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

@Entity({ name: 'booking_reviews' })
@Index('uq_booking_reviews_booking_id', ['bookingId'], { unique: true })
export class BookingReview extends BaseEntity {
  @Column({ type: 'uuid' })
  bookingId!: string;

  @Column({ type: 'uuid' })
  listingId!: string;

  @Column({ type: 'uuid' })
  customerId!: string;

  @Column({ type: 'uuid' })
  vendorId!: string;

  @Column({ type: 'smallint' })
  rating!: number;

  @Column({ type: 'varchar', length: 1000 })
  comment!: string;
}
