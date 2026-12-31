import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Payment } from './entities/payment.entity';
import { PaymentMethod, PaymentStatus } from '../../common/enums/finance.enum';
import { VerifyBookingAdvanceDto } from './dto/verify-booking-advance.dto';

export type ChargeDetails = {
  method: PaymentMethod;
  upiId?: string;
  cardNumber?: string;
  cardHolder?: string;
  cardExpiry?: string;
  bankCode?: string;
};

const BANKS = new Set(['SBI', 'HDFC', 'ICICI', 'AXIS', 'KOTAK', 'PNB', 'BOB', 'UNION']);
export const UPI_PAYEE_ID = '9848905979@ybl';
export const UPI_PAYEE_NAME = 'NALLAMILLI RAMAKRISHNA';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly config: ConfigService,
  ) {}

  createForBooking(bookingId: string, amount: number, method: PaymentMethod = PaymentMethod.CASH) {
    return this.payments.save(
      this.payments.create({
        booking: { id: bookingId },
        amount: amount.toFixed(2),
        status: PaymentStatus.PENDING,
        method,
        reference: `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        gateway: 'bookitall',
      }),
    );
  }

  async getByBooking(bookingId: string) {
    const payment = await this.payments.findOne({ where: { booking: { id: bookingId } } });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  async createRazorpayAdvanceOrder(
    bookingId: string,
    amount: number,
    bookingNumber: string,
  ) {
    const { keyId } = this.razorpayCredentials();
    const amountInPaise = Math.round(amount * 100);
    if (!Number.isSafeInteger(amountInPaise) || amountInPaise < 100) {
      throw new BadRequestException(
        'Hotel advance payment must be at least ₹1.',
      );
    }

    const payment = await this.getByBooking(bookingId);
    if (
      payment.status === PaymentStatus.SUCCESS ||
      payment.status === PaymentStatus.REFUNDED
    ) {
      throw new ConflictException(
        'This booking already has a completed payment.',
      );
    }
    const existing = payment.gatewayPayload?.razorpayOrderId;
    if (
      typeof existing === 'string' &&
      payment.gatewayPayload?.advanceAmountInPaise === amountInPaise
    ) {
      return {
        keyId,
        orderId: existing,
        amount: amountInPaise,
        currency: 'INR',
      };
    }

    const order = await this.razorpayRequest<{
      id: string;
      amount: number;
      currency: string;
    }>('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: amountInPaise,
        currency: 'INR',
        receipt: `hotel_${randomUUID().replaceAll('-', '').slice(0, 32)}`,
        notes: { bookingNumber },
      }),
    });
    if (
      !order.id ||
      order.amount !== amountInPaise ||
      order.currency !== 'INR'
    ) {
      this.logger.error('Razorpay returned an invalid hotel advance order');
      throw new BadGatewayException(
        'Payment provider returned an invalid order. Please try again.',
      );
    }

    payment.amount = (amountInPaise / 100).toFixed(2);
    payment.gateway = 'razorpay';
    payment.gatewayPayload = {
      razorpayOrderId: order.id,
      advanceAmountInPaise: amountInPaise,
    };
    await this.payments.save(payment);
    return { keyId, orderId: order.id, amount: amountInPaise, currency: 'INR' };
  }

  async verifyRazorpayAdvancePayment(
    bookingId: string,
    dto: VerifyBookingAdvanceDto,
  ) {
    const { keySecret } = this.razorpayCredentials();
    const orderId = dto.razorpay_order_id.trim();
    const paymentId = dto.razorpay_payment_id.trim();
    const signature = dto.razorpay_signature.trim();
    if (!orderId || !paymentId || !/^[a-f\d]{64}$/i.test(signature)) {
      throw new BadRequestException(
        'Payment verification details are invalid.',
      );
    }

    const paymentRow = await this.getByBooking(bookingId);
    const recordedOrder = paymentRow.gatewayPayload?.razorpayOrderId;
    const amountInPaise = Number(
      paymentRow.gatewayPayload?.advanceAmountInPaise,
    );
    if (paymentRow.status === PaymentStatus.SUCCESS) {
      if (
        paymentRow.gatewayPayload?.razorpayPaymentId === paymentId &&
        recordedOrder === orderId
      ) {
        return paymentRow;
      }
      throw new ConflictException('This booking has already been paid.');
    }
    if (
      paymentRow.status === PaymentStatus.REFUNDED ||
      typeof recordedOrder !== 'string' ||
      recordedOrder !== orderId ||
      !Number.isSafeInteger(amountInPaise) ||
      amountInPaise < 100
    ) {
      throw new BadRequestException('This payment order is no longer valid.');
    }

    const expectedSignature = createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest();
    const suppliedSignature = Buffer.from(signature, 'hex');
    if (
      expectedSignature.length !== suppliedSignature.length ||
      !timingSafeEqual(expectedSignature, suppliedSignature)
    ) {
      throw new BadRequestException('Payment signature could not be verified.');
    }

    let razorpayPayment = await this.razorpayRequest<{
      id: string;
      order_id: string;
      amount: number;
      currency: string;
      status: string;
      method?: string;
    }>(`/payments/${encodeURIComponent(paymentId)}`, { method: 'GET' });
    if (
      razorpayPayment.id !== paymentId ||
      razorpayPayment.order_id !== orderId ||
      razorpayPayment.amount !== amountInPaise ||
      razorpayPayment.currency !== 'INR'
    ) {
      throw new BadRequestException(
        'Payment does not match this hotel advance.',
      );
    }
    if (razorpayPayment.status === 'authorized') {
      razorpayPayment = await this.razorpayRequest<typeof razorpayPayment>(
        `/payments/${encodeURIComponent(paymentId)}/capture`,
        {
          method: 'POST',
          body: JSON.stringify({ amount: amountInPaise, currency: 'INR' }),
        },
      );
    }
    if (razorpayPayment.status !== 'captured') {
      throw new BadRequestException('Payment has not been captured.');
    }

    paymentRow.status = PaymentStatus.SUCCESS;
    paymentRow.paidAt = new Date();
    paymentRow.method = this.paymentMethodFor(razorpayPayment.method);
    paymentRow.gateway = 'razorpay';
    paymentRow.amount = (amountInPaise / 100).toFixed(2);
    paymentRow.gatewayPayload = {
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      advanceAmountInPaise: amountInPaise,
      channel: razorpayPayment.method ?? 'unknown',
      capturedAt: new Date().toISOString(),
    };
    return this.payments.save(paymentRow);
  }

  validateCharge(details: ChargeDetails) {
    if (details.method === PaymentMethod.CASH) return;
    this.buildChargePayload(details);
  }

  async capture(bookingId: string, details: ChargeDetails) {
    const payment = await this.getByBooking(bookingId);
    if (payment.status === PaymentStatus.SUCCESS) {
      return payment;
    }
    if (payment.status === PaymentStatus.REFUNDED) {
      throw new BadRequestException('This payment was refunded');
    }
    if (details.method === PaymentMethod.CASH) {
      return this.markPayAfterService(payment);
    }
    const payload = this.buildChargePayload(details);
    payment.status = PaymentStatus.SUCCESS;
    payment.method = details.method;
    payment.paidAt = new Date();
    payment.gateway = 'bookitall';
    payment.gatewayPayload = payload;
    return this.payments.save(payment);
  }

  normalizeUpiUtr(raw?: string) {
    const utr = String(raw ?? '').replace(/\s+/g, '').trim();
    if (!utr) return undefined;
    if (!/^[a-z0-9_-]{6,40}$/i.test(utr)) {
      throw new BadRequestException('Enter a valid transaction ID / UTR (or upload the payment screenshot)');
    }
    return utr;
  }

  normalizeUpiProof(raw?: string) {
    const value = String(raw ?? '').trim();
    if (!value) return undefined;
    if (!/^\/uploads\/payment-proofs\/[a-z0-9._-]+$/i.test(value) || value.includes('..')) {
      throw new BadRequestException('Invalid payment screenshot reference');
    }
    return value;
  }

  validateManualUpiSubmission(rawProofUrl?: string, rawUtr?: string) {
    const proofUrl = this.normalizeUpiProof(rawProofUrl);
    const utr = this.normalizeUpiUtr(rawUtr);
    if (!proofUrl && !utr) {
      throw new BadRequestException('Upload the payment screenshot (or enter the transaction ID / UTR)');
    }
    return { proofUrl, utr };
  }

  async recordManualUpiPending(
    bookingId: string,
    opts: { proofUrl?: string; utr?: string; amount?: number },
  ) {
    const { proofUrl, utr } = this.validateManualUpiSubmission(opts.proofUrl, opts.utr);
    const payment = await this.getByBooking(bookingId);
    if (payment.status === PaymentStatus.SUCCESS) {
      throw new ConflictException('This booking is already paid');
    }
    if (payment.status === PaymentStatus.REFUNDED) {
      throw new BadRequestException('This payment was refunded');
    }
    if (opts.amount != null && Number.isFinite(opts.amount) && opts.amount > 0) {
      payment.amount = opts.amount.toFixed(2);
    }
    payment.status = PaymentStatus.PENDING;
    payment.method = PaymentMethod.UPI;
    payment.paidAt = null;
    payment.gateway = 'upi_manual';
    payment.gatewayPayload = {
      channel: 'UPI',
      manualUpi: true,
      upiId: UPI_PAYEE_ID,
      payeeName: UPI_PAYEE_NAME,
      ...(utr ? { utr } : {}),
      ...(proofUrl ? { proofUrl } : {}),
      submittedAt: new Date().toISOString(),
    };
    return this.payments.save(payment);
  }

  async markPayAfterService(paymentOrId: Payment | string) {
    const payment = typeof paymentOrId === 'string' ? await this.getByBooking(paymentOrId) : paymentOrId;
    if (payment.status === PaymentStatus.SUCCESS) {
      return payment;
    }
    payment.status = PaymentStatus.PENDING;
    payment.method = PaymentMethod.CASH;
    payment.paidAt = null;
    payment.gateway = 'bookitall';
    payment.gatewayPayload = { payAfterService: true, markedAt: new Date().toISOString() };
    return this.payments.save(payment);
  }

  async fail(bookingId: string, method: PaymentMethod, reason: string) {
    const payment = await this.getByBooking(bookingId);
    if (payment.status === PaymentStatus.SUCCESS) {
      return payment;
    }
    payment.status = PaymentStatus.FAILED;
    payment.method = method;
    payment.paidAt = null;
    payment.gatewayPayload = { failed: true, reason, failedAt: new Date().toISOString() };
    return this.payments.save(payment);
  }

  async collectOffline(bookingId: string, collectedBy = 'admin') {
    const payment = await this.getByBooking(bookingId);
    if (payment.status === PaymentStatus.SUCCESS) {
      return payment;
    }
    if (payment.status === PaymentStatus.REFUNDED) {
      throw new BadRequestException('This payment was refunded');
    }
    payment.status = PaymentStatus.SUCCESS;
    payment.method = payment.method || PaymentMethod.CASH;
    payment.paidAt = new Date();
    payment.gateway = 'bookitall';
    payment.gatewayPayload = {
      ...(payment.gatewayPayload ?? {}),
      collectedBy,
      capturedAt: new Date().toISOString(),
    };
    return this.payments.save(payment);
  }

  async refund(bookingId: string) {
    const payment = await this.payments.findOne({ where: { booking: { id: bookingId } } });
    if (!payment) {
      return null;
    }
    if (payment.status === PaymentStatus.REFUNDED) {
      return payment;
    }
    if (payment.status !== PaymentStatus.SUCCESS) {
      return payment;
    }
    if (payment.gateway === 'razorpay') {
      const paymentId = payment.gatewayPayload?.razorpayPaymentId;
      const amountInPaise = Math.round(Number(payment.amount) * 100);
      if (
        typeof paymentId !== 'string' ||
        !Number.isSafeInteger(amountInPaise) ||
        amountInPaise < 100
      ) {
        throw new BadRequestException(
          'The hotel advance cannot be refunded because its payment details are incomplete.',
        );
      }

      type RazorpayRefund = {
        id: string;
        payment_id: string;
        amount: number;
        status: string;
        notes?: Record<string, string>;
      };
      const refunds = await this.razorpayRequest<{ items?: RazorpayRefund[] }>(
        `/payments/${encodeURIComponent(paymentId)}/refunds`,
        { method: 'GET' },
      );
      let refund = refunds.items?.find(
        (item) =>
          item.notes?.bookitallPaymentReference === payment.reference &&
          item.status !== 'failed',
      );
      if (!refund) {
        refund = await this.razorpayRequest<RazorpayRefund>(
          `/payments/${encodeURIComponent(paymentId)}/refund`,
          {
            method: 'POST',
            body: JSON.stringify({
              amount: amountInPaise,
              notes: { bookitallPaymentReference: payment.reference },
            }),
          },
        );
      }
      if (
        !refund.id ||
        refund.payment_id !== paymentId ||
        refund.amount !== amountInPaise ||
        !['pending', 'processed'].includes(refund.status)
      ) {
        throw new BadGatewayException(
          'The payment provider could not confirm the hotel advance refund.',
        );
      }
      payment.status = PaymentStatus.REFUNDED;
      payment.gatewayPayload = {
        ...(payment.gatewayPayload ?? {}),
        razorpayRefundId: refund.id,
        refundStatus: refund.status,
        refundedAt: new Date().toISOString(),
      };
      return this.payments.save(payment);
    }
    payment.status = PaymentStatus.REFUNDED;
    payment.gatewayPayload = {
      ...(payment.gatewayPayload ?? {}),
      refunded: true,
      refundedAt: new Date().toISOString(),
    };
    return this.payments.save(payment);
  }

  private buildChargePayload(details: ChargeDetails): Record<string, unknown> {
    const capturedAt = new Date().toISOString();
    if (details.method === PaymentMethod.UPI) {
      const upiId = (details.upiId ?? '').trim().toLowerCase();
      if (!upiId) {
        return { channel: 'UPI', collect: true, capturedAt };
      }
      if (!/^[a-z0-9._-]{2,256}@[a-z]{2,64}$/i.test(upiId)) {
        throw new BadRequestException('Enter a valid UPI ID, like name@oksbi');
      }
      return { channel: 'UPI', upiId, capturedAt };
    }
    if (details.method === PaymentMethod.CARD) {
      const number = (details.cardNumber ?? '').replace(/\s+/g, '');
      const holder = (details.cardHolder ?? '').trim();
      const expiry = (details.cardExpiry ?? '').trim();
      if (!number && !holder && !expiry) {
        return { channel: 'CARD', collect: true, capturedAt };
      }
      if (!holder) {
        throw new BadRequestException('Enter the name on the card');
      }
      if (!/^\d{13,19}$/.test(number) || !this.luhn(number)) {
        throw new BadRequestException('Enter a valid card number');
      }
      if (!this.validExpiry(expiry)) {
        throw new BadRequestException('Card expiry must be a future month (MM/YY)');
      }
      return {
        channel: 'CARD',
        brand: this.cardBrand(number),
        last4: number.slice(-4),
        holder,
        expiry,
        capturedAt,
      };
    }
    if (details.method === PaymentMethod.NET_BANKING) {
      const bankCode = (details.bankCode ?? '').trim().toUpperCase();
      if (!bankCode) {
        return { channel: 'NET_BANKING', collect: true, capturedAt };
      }
      if (!BANKS.has(bankCode)) {
        throw new BadRequestException('Choose a bank for net banking');
      }
      return { channel: 'NET_BANKING', bankCode, capturedAt };
    }
    if (details.method === PaymentMethod.WALLET) {
      return { channel: 'WALLET', capturedAt };
    }
    throw new BadRequestException('Choose a payment method');
  }

  private paymentMethodFor(method?: string) {
    switch (method) {
      case 'card':
        return PaymentMethod.CARD;
      case 'netbanking':
        return PaymentMethod.NET_BANKING;
      case 'wallet':
        return PaymentMethod.WALLET;
      case 'upi':
      default:
        return PaymentMethod.UPI;
    }
  }

  private razorpayCredentials() {
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID')?.trim();
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET')?.trim();
    if (!keyId || !keySecret) {
      throw new ServiceUnavailableException(
        'Hotel advance payments are not configured yet. Please contact support.',
      );
    }
    return { keyId, keySecret };
  }

  private async razorpayRequest<T>(
    path: string,
    init: RequestInit,
  ): Promise<T> {
    const { keyId, keySecret } = this.razorpayCredentials();
    let response: Response;
    try {
      response = await fetch(`https://api.razorpay.com/v1${path}`, {
        ...init,
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
          ...init.headers,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.error(
        'Could not reach Razorpay',
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'Could not reach the payment provider. Please try again.',
      );
    }
    if (!response.ok) {
      this.logger.warn(
        `Razorpay request failed with status ${response.status}`,
      );
      throw new BadGatewayException(
        'The payment provider could not process this request. Please try again.',
      );
    }
    try {
      return (await response.json()) as T;
    } catch (error) {
      this.logger.error(
        'Razorpay returned an invalid response',
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'The payment provider returned an invalid response.',
      );
    }
  }

  private cardBrand(number: string) {
    if (number.startsWith('4')) return 'VISA';
    if (/^5[1-5]/.test(number)) return 'MASTERCARD';
    if (/^6/.test(number)) return 'RUPAY';
    return 'CARD';
  }

  private validExpiry(value: string) {
    const match = value.match(/^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/);
    if (!match) return false;
    const month = Number(match[1]);
    const year = 2000 + Number(match[2]);
    const end = new Date(year, month, 0, 23, 59, 59);
    return end.getTime() >= Date.now();
  }

  private luhn(number: string) {
    let sum = 0;
    let alt = false;
    for (let i = number.length - 1; i >= 0; i -= 1) {
      let digit = Number(number[i]);
      if (alt) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      alt = !alt;
    }
    return sum % 10 === 0;
  }
}
