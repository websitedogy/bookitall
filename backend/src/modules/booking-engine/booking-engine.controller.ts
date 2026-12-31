import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { BookingEngineService } from './booking-engine.service';
import { CheckoutDto, CompleteBookingDto, CreateBookingDto, ListBookingsQuery, PayBookingDto, RejectBookingDto, UpdateBookingStatusDto } from './dto/booking.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { paginateMeta } from '../../common/dto/pagination.dto';
import { BookingStatus } from '../../common/enums/booking.enum';
import { VerifyBookingAdvanceDto } from '../payments/dto/verify-booking-advance.dto';
import { photoInterceptor } from '../../common/uploads/photos.interceptor';

@Controller('bookings')
export class BookingEngineController {
  constructor(private readonly engine: BookingEngineService) {}

  @Post()
  create(@CurrentUser('id') userId: string, @Body() dto: CreateBookingDto) {
    return this.engine.create(userId, dto);
  }

  @Post('quote')
  quote(@Body() dto: CheckoutDto) {
    return this.engine.quote(dto);
  }

  @Post('upi-proof')
  @UseInterceptors(photoInterceptor('payment-proofs', 'proof'))
  uploadUpiProof(@UploadedFile() file?: { filename: string }) {
    if (!file?.filename) {
      throw new BadRequestException('Please upload the payment screenshot');
    }
    return { proofUrl: `/uploads/payment-proofs/${file.filename}` };
  }

  @Post('checkout')
  checkout(@CurrentUser('id') userId: string, @Body() dto: CheckoutDto) {
    return this.engine.checkout(userId, dto);
  }

  @Post(':id/pay')
  pay(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: PayBookingDto) {
    return this.engine.pay(userId, id, dto);
  }

  @Post(':id/advance-payment/order')
  createHotelAdvanceOrder(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.engine.createHotelAdvanceOrder(userId, id);
  }

  @Post(':id/advance-payment/verify')
  verifyHotelAdvancePayment(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: VerifyBookingAdvanceDto,
  ) {
    return this.engine.verifyHotelAdvancePayment(userId, id, dto);
  }

  @Post(':id/accept')
  accept(@CurrentUser('id') userId: string, @CurrentUser('role') role: string, @Param('id') id: string) {
    return this.engine.acceptOrder(userId, role, id);
  }

  @Post(':id/reject')
  reject(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Param('id') id: string,
    @Body() dto: RejectBookingDto,
  ) {
    return this.engine.rejectOrder(userId, role, id, dto);
  }

  @Post(':id/start')
  start(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Param('id') id: string,
    @Body() dto: CompleteBookingDto,
  ) {
    return this.engine.startServiceWithCode(userId, role, id, dto.otp);
  }

  @Post(':id/complete')
  complete(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Param('id') id: string,
  ) {
    return this.engine.completeService(userId, role, id);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Param('id') id: string,
    @Body() dto: UpdateBookingStatusDto,
  ) {
    return this.engine.updateStatus(userId, role, id, dto.status as BookingStatus, dto.note);
  }

  @Get()
  async list(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Query() query: ListBookingsQuery,
  ) {
    const result = await this.engine.listForUser(userId, role, query.page, query.limit, query.scope ?? 'mine');
    return { data: result.data, meta: paginateMeta(query.page, query.limit, result.total) };
  }


  @Post(':id/reviews')
  createReview(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: { rating: number; comment: string },
  ) {
    return this.engine.createReview(userId, id, Number(body.rating), body.comment);
  }

  @Public()
  @Get('listing/:listingId/reviews')
  listReviews(@Param('listingId') listingId: string) {
    return this.engine.listReviews(listingId);
  }

  @Public()
  @Get('special-schedule/:scheduleId/reviews')
  listCabScheduleReviews(@Param('scheduleId') scheduleId: string) {
    return this.engine.listCabScheduleReviews(scheduleId);
  }

  @Get(':id')
  get(@CurrentUser('id') userId: string, @CurrentUser('role') role: string, @Param('id') id: string) {
    return this.engine.getForUser(id, userId, role);
  }
}
