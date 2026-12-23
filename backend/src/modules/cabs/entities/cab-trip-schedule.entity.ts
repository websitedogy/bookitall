import { Column, Entity, Index, JoinColumn, ManyToOne, RelationId } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { User } from '../../users/entities/user.entity';
import { Vehicle } from './vehicle.entity';

@Entity({ name: 'cab_trip_schedules' })
export class CabTripSchedule extends BaseEntity {
  @ManyToOne(() => User)
  @JoinColumn({ name: 'partner_id', referencedColumnName: 'id' })
  partner!: User;

  @RelationId((schedule: CabTripSchedule) => schedule.partner)
  partnerId!: string;

  @ManyToOne(() => Vehicle)
  @JoinColumn({ name: 'vehicle_id', referencedColumnName: 'id' })
  vehicle!: Vehicle;

  @RelationId((schedule: CabTripSchedule) => schedule.vehicle)
  vehicleId!: string;

  @Column({ type: 'varchar', length: 160 })
  fromPlace!: string;

  @Column({ type: 'varchar', length: 160 })
  toPlace!: string;

  @Index()
  @Column({ type: 'timestamptz' })
  departureAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  arrivalAt!: Date | null;

  @Column({ type: 'integer' })
  seatsOffered!: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  pricePerSeat!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'OPEN' })
  status!: 'OPEN' | 'CANCELLED' | 'COMPLETED';
}
