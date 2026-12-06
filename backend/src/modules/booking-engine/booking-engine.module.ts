import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Booking, BookingStatusHistory } from './entities/booking.entity';
import { BookingReview } from './entities/booking-review.entity';
import { BookingEngineService } from './booking-engine.service';
import { BookingEngineController } from './booking-engine.controller';
import { HotelsModule } from '../hotels/hotels.module';
import { ToursModule } from '../tours/tours.module';
import { CabsModule } from '../cabs/cabs.module';
import { HomeServicesModule } from '../home-services/home-services.module';
import { CommissionModule } from '../commission/commission.module';
import { WalletModule } from '../wallet/wallet.module';
import { PaymentsModule } from '../payments/payments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { VendorListingsModule } from '../vendor-listings/vendor-listings.module';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { CabTripRequest } from '../cabs/entities/cab-trip-request.entity';
import { CabTripSchedule } from '../cabs/entities/cab-trip-schedule.entity';
import { GoodsTransportSchedule } from '../special-schedules/entities/goods-transport-schedule.entity';
import { PlatformServicesModule } from '../platform-services/platform-services.module';
import { VendorListing } from '../vendor-listings/entities/vendor-listing.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Booking,
      BookingStatusHistory,
      BookingReview,
      CabTripRequest,
      CabTripSchedule,
      GoodsTransportSchedule,
      VendorListing,
    ]),
    HotelsModule,
    ToursModule,
    CabsModule,
    HomeServicesModule,
    CommissionModule,
    WalletModule,
    PaymentsModule,
    NotificationsModule,
    RealtimeModule,
    VendorListingsModule,
    MailModule,
    UsersModule,
    PlatformServicesModule,
  ],
  providers: [BookingEngineService],
  controllers: [BookingEngineController],
  exports: [BookingEngineService],
})
export class BookingEngineModule {}
