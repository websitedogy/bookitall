import { IsString, Matches, MaxLength } from 'class-validator';

export class VerifyBookingAdvanceDto {
  @IsString()
  @MaxLength(64)
  razorpay_order_id!: string;

  @IsString()
  @MaxLength(64)
  razorpay_payment_id!: string;

  @IsString()
  @Matches(/^[a-f\d]{64}$/i)
  razorpay_signature!: string;
}
