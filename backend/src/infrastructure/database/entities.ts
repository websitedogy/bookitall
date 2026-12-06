import { User } from '../../modules/users/entities/user.entity';
import { Hotel } from '../../modules/hotels/entities/hotel.entity';
import { HotelRoomType } from '../../modules/hotels/entities/hotel-room-type.entity';
import { Tour } from '../../modules/tours/entities/tour.entity';
import { Vehicle } from '../../modules/cabs/entities/vehicle.entity';
import { CabTripSchedule } from '../../modules/cabs/entities/cab-trip-schedule.entity';
import { CabTripRequest } from '../../modules/cabs/entities/cab-trip-request.entity';
import { HomeService } from '../../modules/home-services/entities/home-service.entity';
import { Booking, BookingStatusHistory } from '../../modules/booking-engine/entities/booking.entity';
import { BookingReview } from '../../modules/booking-engine/entities/booking-review.entity';
import { Payment } from '../../modules/payments/entities/payment.entity';
import { VendorCreditTransaction, Wallet, WalletTransaction } from '../../modules/wallet/entities/wallet.entity';
import { VendorCreditSetting } from '../../modules/wallet/entities/vendor-credit-setting.entity';
import { VendorCreditPurchase } from '../../modules/wallet/entities/vendor-credit-purchase.entity';
import { CommissionLedger, CommissionRule } from '../../modules/commission/entities/commission.entity';
import { Payout } from '../../modules/payout/entities/payout.entity';
import { LocationPing } from '../../modules/gps/entities/location-ping.entity';
import { Notification } from '../../modules/notifications/entities/notification.entity';
import { PushSubscription } from '../../modules/notifications/entities/push-subscription.entity';
import { VendorListing } from '../../modules/vendor-listings/entities/vendor-listing.entity';
import { SupportTicket } from '../../modules/admin/entities/support-ticket.entity';
import { SupportMessage } from '../../modules/admin/entities/support-message.entity';
import { SubEditorProfile } from '../../modules/admin/entities/sub-editor-profile.entity';
import { SubEditorPermission } from '../../modules/admin/entities/sub-editor-permission.entity';
import { PlatformService } from '../../modules/platform-services/entities/platform-service.entity';
import { HeroBanner } from '../../modules/hero-banners/entities/hero-banner.entity';
import { GoodsTransportSchedule } from '../../modules/special-schedules/entities/goods-transport-schedule.entity';

export const ALL_ENTITIES = [
  User,
  Hotel,
  HotelRoomType,
  Tour,
  Vehicle,
  CabTripSchedule,
  CabTripRequest,
  GoodsTransportSchedule,
  HomeService,
  VendorListing,
  Booking,
  BookingStatusHistory,
  BookingReview,
  Payment,
  Wallet,
  WalletTransaction,
  VendorCreditSetting,
  VendorCreditPurchase,
  VendorCreditTransaction,
  CommissionRule,
  CommissionLedger,
  Payout,
  LocationPing,
  Notification,
  PushSubscription,
  SupportTicket,
  SupportMessage,
  SubEditorProfile,
  SubEditorPermission,
  PlatformService,
  HeroBanner,
];
