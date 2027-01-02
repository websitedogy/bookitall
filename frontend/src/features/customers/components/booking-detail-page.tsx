"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useAuthHydrated } from "@/features/auth/store";
import { api, ApiError } from "@/shared/lib/api";
import { formatIstDate, formatIstDateTime, inr } from "@/shared/lib/format";
import type { Booking } from "@/shared/types/catalog";
import { cn } from "@/shared/lib/cn";
import { serviceLocationOf, vendorSeesCustomerLocation, vendorSeesCustomerPhone, customerNameOf, customerPhoneOf, serviceLabelOf, titleOf, hotelStatusLabel, hotelStayTimesOf, serviceCanCloseWithCode, CustomerCompletionCode, VendorCompletionForm } from "@/features/booking/components/bookings-list";
import { VendorRejectPanel } from "@/features/vendors/my-orders/vendor-reject-panel";
import {
  emptyPayment,
  isUpiEligibleCategory,
  PaymentFields,
  paymentPayload,
  uploadPaymentProof,
  validatePaymentDraft,
  type PaymentDraft,
} from "@/features/cart/payment-fields";
import { mediaUrl } from "@/shared/lib/stable-image";
import { openRazorpayCheckout, type RazorpayOrder } from "@/shared/lib/razorpay-checkout";

export function BookingDetailPage({ id }: { id: string }) {
  const router = useRouter();
  const ready = useAuthHydrated();
  const token = useAuth((s) => s.accessToken);
  const user = useAuth((s) => s.user);
  const userId = user?.id;
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [draft, setDraft] = useState<PaymentDraft>(() => emptyPayment("CASH"));
  const [advanceChannel, setAdvanceChannel] = useState<"UPI" | "RAZORPAY">("UPI");

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      router.replace(`/login?next=/my-bookings/${id}`);
      return;
    }
    let stop = false;
    function load() {
      api<Booking>(`/bookings/${id}`, { token })
        .then((res) => {
          if (!stop) setBooking(res.data ?? null);
        })
        .catch((err: unknown) => {
          if (!stop) setError(err instanceof Error ? err.message : "Could not load booking");
        });
    }
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [id, token, ready, router]);

  async function pay(overrideMethod?: "CASH" | "UPI") {
    if (!token || !booking) return;
    const submitDraft: PaymentDraft = {
      method: overrideMethod ?? draft.method,
      utr: draft.utr,
      proofFile: draft.proofFile,
      proofUrl: draft.proofUrl,
    };
    const validationError = validatePaymentDraft(submitDraft);
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      let proofUrl = submitDraft.proofUrl;
      if (submitDraft.method === "UPI" && submitDraft.proofFile && !proofUrl) {
        proofUrl = await uploadPaymentProof(submitDraft.proofFile, token);
        setDraft((current) => ({ ...current, proofUrl }));
      }
      const res = await api<Booking>(`/bookings/${booking.id}/pay`, {
        method: "POST",
        token,
        body: JSON.stringify(paymentPayload(submitDraft, proofUrl)),
      });
      setBooking(res.data ?? booking);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not confirm booking");
    } finally {
      setBusy(false);
    }
  }

  async function payHotelAdvance() {
    if (!token || !booking) return;
    setBusy(true);
    setError("");
    try {
      const order = await api<RazorpayOrder>(`/bookings/${booking.id}/advance-payment/order`, {
        method: "POST",
        token,
      });
      if (!order.data?.keyId || !order.data.orderId) {
        throw new Error("Could not start hotel advance payment.");
      }
      const response = await openRazorpayCheckout(order.data, {
        name: user?.fullName ?? undefined,
        email: user?.email ?? undefined,
        phone: user?.phone,
        description: `Hotel advance · ${titleOf(booking)}`,
      });
      const verified = await api<Booking>(`/bookings/${booking.id}/advance-payment/verify`, {
        method: "POST",
        token,
        body: JSON.stringify(response),
      });
      setBooking(verified.data ?? booking);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not pay hotel advance");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!token || !booking) return;
    if (typeof window !== "undefined" && !window.confirm("Are you sure you want to cancel this booking?")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<Booking>(`/bookings/${booking.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: "CANCELLED", note: isVendorView ? "Cancelled by vendor" : "Cancelled by customer" }),
      });
      setBooking(res.data ?? booking);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not cancel");
    } finally {
      setBusy(false);
    }
  }

  async function decide(action: "accept" | "reject", payload?: { reason: string; comment: string }) {
    if (!token || !booking) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<Booking>(`/bookings/${booking.id}/${action}`, {
        method: "POST",
        token,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      setRejecting(false);
      setBooking(res.data ?? booking);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update");
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !token) return <p className="text-sm text-[var(--text-muted)]">Loading…</p>;
  if (!booking) {
    return (
      <div className="rounded-3xl bg-white p-6 text-center ring-1 ring-[var(--border)]">
        <p className="font-semibold">{error || "Booking not found"}</p>
        <Link href="/my-bookings" className="mt-4 inline-flex text-sm font-medium text-[var(--primary)]">
          Back to bookings
        </Link>
      </div>
    );
  }

  const isVendorView = booking.partnerId === userId || booking.assigneeId === userId;
  const title = isVendorView
    ? customerNameOf(booking) || serviceLabelOf(booking)
    : String(
        booking.details?.listingTitle || booking.details?.hotelName || booking.details?.tourName || booking.details?.serviceName || booking.type,
      );
  const isSpecialSchedule = Boolean(booking.details?.specialScheduleId);
  const unpaid = booking.payment?.status === "PENDING" || booking.payment?.status === "FAILED" || !booking.payment;
  const canPay = unpaid && !["CANCELLED", "REFUNDED", "COMPLETED"].includes(booking.status) && booking.status === "AWAITING_PAYMENT";
  const canCancel =
    ["AWAITING_PAYMENT", "PENDING", "CONFIRMED", "ASSIGNED", "IN_PROGRESS"].includes(booking.status) &&
    (booking.customerId === userId || booking.partnerId === userId || booking.assigneeId === userId);
  const waitingVendor = booking.status === "PENDING" && !booking.escalatedToAdmin;
  const waitingAdmin = booking.status === "PENDING" && Boolean(booking.escalatedToAdmin);
  const vendorCanDecide =
    waitingVendor && isVendorView && (!booking.vendorRespondBy || new Date(booking.vendorRespondBy).getTime() > Date.now());
  const isHotel = booking.type === "HOTEL";
  const bookingCategory = String(booking.details?.listingCategory ?? booking.details?.category ?? "");
  const upiEligible = isHotel || booking.type === "CAB" || isUpiEligibleCategory(bookingCategory);
  const submittedUtr = typeof booking.payment?.gatewayPayload?.utr === "string"
    ? booking.payment.gatewayPayload.utr
    : "";
  const submittedProofUrl = typeof booking.payment?.gatewayPayload?.proofUrl === "string"
    ? booking.payment.gatewayPayload.proofUrl
    : "";
  const upiPendingVerification =
    booking.payment?.method === "UPI" &&
    booking.payment?.status === "PENDING" &&
    Boolean(submittedUtr || submittedProofUrl);
  const stayIn = String(booking.details?.checkIn ?? "").slice(0, 10);
  const stayOut = String(booking.details?.checkOut ?? "").slice(0, 10);
  const vendorCanCheckIn = isVendorView && isHotel && booking.status === "CONFIRMED";
  const vendorCanVacate =
    isVendorView && isHotel && (booking.status === "IN_PROGRESS" || booking.status === "CONFIRMED");

  async function setStayStatus(status: "IN_PROGRESS" | "COMPLETED", note: string) {
    if (!token || !booking) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<Booking>(`/bookings/${booking.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status, note }),
      });
      setBooking(res.data ?? booking);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update stay");
    } finally {
      setBusy(false);
    }
  }

  const backHref = isVendorView ? "/vendors/my-orders" : "/my-bookings";
  const backLabel = isVendorView ? "My Orders" : "My Bookings";
  const confirmedOrBeyond = ["CONFIRMED", "ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(booking.status);
  const vendorContactPhone = String(booking.details?.driverPhone || booking.details?.vendorPhone || "").trim();
  const reviewListingId =
    booking.type === "CAB" && booking.details?.specialScheduleType === "cabs"
      ? String(booking.details?.specialScheduleId ?? "")
      : String(
          booking.details?.listingId ??
            booking.details?.hotelId ??
            booking.details?.tourId ??
            booking.details?.serviceId ??
            booking.details?.vehicleId ??
            "",
        );
  const reviewsUrl = reviewListingId
    ? booking.type === "CAB" && booking.details?.specialScheduleType === "cabs"
      ? `/bookings/special-schedule/${reviewListingId}/reviews`
      : `/bookings/listing/${reviewListingId}/reviews`
    : "";
  const existingRating = Number(booking.details?.customerRating);
  const existingReview = String(booking.details?.customerReview ?? "").trim();
  const hasExistingRating = Number.isFinite(existingRating) && existingRating >= 1 && existingRating <= 5;

  return (
    <div className="mx-auto max-w-lg">
      <Link href={backHref} className="text-sm font-medium text-[var(--primary)]">
        ← {backLabel}
      </Link>
      <article className="mt-4 border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">
          {isVendorView ? serviceLabelOf(booking) : booking.type.replaceAll("_", " ")}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{booking.bookingNumber}</p>
        <span className="mt-3 inline-flex text-[11px] font-semibold uppercase tracking-wide text-amber-700">
          {waitingAdmin ? "Admin" : waitingVendor ? "Waiting vendor" : hotelStatusLabel(booking) || booking.status.replaceAll("_", " ")}
        </span>
        <dl className="mt-5 divide-y divide-[var(--border)] text-sm">
          <Row label="Total" value={inr(booking.total)} />
          {booking.createdAt ? <Row label="Booked on" value={formatIstDateTime(booking.createdAt)} /> : null}
          {stayIn && stayOut ? <Row label="Stay" value={`${stayIn} → ${stayOut}`} /> : booking.scheduledAt ? <Row label="When" value={formatIstDateTime(booking.scheduledAt)} /> : null}
          {hotelStayTimesOf(booking) ? <Row label="Timings" value={hotelStayTimesOf(booking)} /> : null}
          {booking.serviceStartedAt ? <Row label="Service started" value={formatIstDateTime(booking.serviceStartedAt)} /> : null}
          {booking.completedAt ? <Row label="Service completed" value={formatIstDateTime(booking.completedAt)} /> : null}
          {booking.details?.seatsRequested ? <Row label="Seats" value={String(booking.details.seatsRequested)} /> : null}
          {isVendorView && vendorSeesCustomerPhone(booking) && customerPhoneOf(booking) ? <Row label="Customer phone" value={customerPhoneOf(booking)} /> : null}
          {booking.details?.roomName ? <Row label="Room" value={String(booking.details.roomName)} /> : null}
          {booking.type === "HOTEL" && booking.details?.quantity ? (
            <Row
              label="Rooms"
              value={`${String(booking.details.quantity)} room${Number(booking.details.quantity) === 1 ? "" : "s"}`}
            />
          ) : null}
          {booking.details?.guests ? <Row label="Members" value={String(booking.details.guests)} /> : null}
          {Number(booking.details?.advancePayment) > 0 ? (
            <Row
              label="Advance required"
              value={inr(Math.min(Number(booking.details.advancePayment), Number(booking.total)))}
            />
          ) : null}
          {booking.details?.children != null ? (
            <Row label="Children" value={Number(booking.details.children) > 0 ? String(booking.details.children) : "None"} />
          ) : null}
          {serviceLocationOf(booking) && (booking.partnerId !== userId || vendorSeesCustomerLocation(booking)) ? (
            <Row
              label={booking.partnerId === userId ? "Customer location" : "Service location"}
              value={
                booking.details?.addressLabel
                  ? `${String(booking.details.addressLabel)} · ${serviceLocationOf(booking)}`
                  : serviceLocationOf(booking)
              }
            />
          ) : waitingAdmin && booking.partnerId === userId ? (
            <Row label="Customer location" value="Visible after admin accepts this order." />
          ) : null}
          {booking.details?.pickupLabel ? <Row label="Pickup" value={String(booking.details.pickupLabel)} /> : null}
          {booking.details?.dropLabel ? <Row label="Destination" value={String(booking.details.dropLabel)} /> : null}
          {booking.details?.specialScheduleType ? (
            <Row
              label="Special schedule"
              value={`${String(booking.details.pickupLabel ?? booking.details.fromPlace ?? "")} → ${String(booking.details.dropLabel ?? booking.details.toPlace ?? "")}`}
            />
          ) : null}
          {booking.details?.vehicleName ? <Row label="Vehicle" value={String(booking.details.vehicleName)} /> : null}
          {booking.type === "CAB" && !isVendorView && booking.assignedDriver ? (
            <>
              <Row label="Driver" value={booking.assignedDriver.fullName} />
              {confirmedOrBeyond && booking.assignedDriver.phone ? (
                <Row label="Driver phone" value={booking.assignedDriver.phone} />
              ) : !confirmedOrBeyond ? (
                <Row label="Driver phone" value="Visible once booking is confirmed" />
              ) : null}
            </>
          ) : null}
          {!isVendorView ? (
            confirmedOrBeyond && vendorContactPhone ? (
              <Row
                label={
                  booking.details?.listingCategory === "drivers" || booking.details?.category === "drivers"
                    ? "Driver phone"
                    : "Vendor phone"
                }
                value={vendorContactPhone}
              />
            ) : !confirmedOrBeyond && !(booking.type === "CAB" && booking.assignedDriver) ? (
              <Row
                label={
                  booking.details?.listingCategory === "drivers" || booking.details?.category === "drivers"
                    ? "Driver phone"
                    : "Vendor phone"
                }
                value="Visible once booking is confirmed"
              />
            ) : null
          ) : null}
          {booking.details?.distanceKm != null ? <Row label="Estimated distance" value={`${booking.details.distanceKm} km`} /> : null}
          {booking.details?.fareKind === "estimated" ? <Row label="Fare" value="Estimated" /> : null}
          {!isVendorView && booking.details?.vendorName ? <Row label="Vendor" value={String(booking.details.vendorName)} /> : null}
          {booking.status === "CANCELLED" && booking.cancellationReason ? (
            <Row label="Reject reason" value={booking.cancellationReason.replace(/^Rejected by (vendor|admin):\s*/i, "")} />
          ) : null}
          {isHotel && booking.payment?.status === "SUCCESS" && Number(booking.details?.advancePayment) > 0 ? (
            <>
              <Row label="Advance paid" value={inr(Number(booking.payment.amount))} />
              <Row
                label="Balance due at hotel"
                value={inr(Math.max(0, Number(booking.total) - Number(booking.payment.amount)))}
              />
            </>
          ) : null}
          {booking.payment?.status ? (
            <Row
              label="Payment"
              value={[
                booking.payment.method === "CASH" ? "Cash on delivery" : booking.payment.method,
                booking.payment.status === "REFUNDED" && booking.payment.gatewayPayload?.refundStatus === "pending"
                  ? "REFUND PROCESSING"
                  : booking.payment.status,
              ].filter(Boolean).join(" · ")}
            />
          ) : null}
          {submittedUtr ? <Row label="UPI UTR" value={submittedUtr} /> : null}
        </dl>
        {upiPendingVerification ? (
          <div className="mt-4 space-y-2 rounded-2xl bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
            <p>
              UPI payment submitted
              {submittedUtr ? (
                <> (Ref <span className="font-mono font-semibold">{submittedUtr}</span>)</>
              ) : null}
              . Waiting for Admin to verify and confirm your booking.
            </p>
            {submittedProofUrl ? (
              <a
                href={mediaUrl(submittedProofUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white p-1.5 ring-1 ring-amber-200"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={mediaUrl(submittedProofUrl)}
                  alt="Uploaded payment screenshot"
                  className="h-12 w-12 rounded-lg object-cover"
                />
                <span className="pr-2 font-semibold text-amber-900 underline">View payment screenshot</span>
              </a>
            ) : null}
          </div>
        ) : null}
        {error ? <p className="mt-4 text-sm text-[var(--error)]">{error}</p> : null}
        {canPay && !upiPendingVerification ? (
          isHotel && Number(booking.details?.advancePayment) > 0 ? (
            <div className="mt-5 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setAdvanceChannel("UPI");
                  }}
                  className={cn(
                    "h-10 rounded-xl text-xs font-semibold ring-1 transition",
                    advanceChannel === "UPI"
                      ? "bg-[#f3ebff] text-[#5f259f] ring-[#5f259f]"
                      : "bg-white text-slate-600 ring-slate-200",
                  )}
                >
                  UPI (PhonePe / QR)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setAdvanceChannel("RAZORPAY");
                  }}
                  className={cn(
                    "h-10 rounded-xl text-xs font-semibold ring-1 transition",
                    advanceChannel === "RAZORPAY"
                      ? "bg-[var(--primary-soft)] text-[var(--primary)] ring-[var(--primary)]"
                      : "bg-white text-slate-600 ring-slate-200",
                  )}
                >
                  Razorpay
                </button>
              </div>
              {advanceChannel === "UPI" ? (
                <>
                  <PaymentFields
                    draft={{
                      method: "UPI",
                      utr: draft.utr,
                      proofFile: draft.proofFile,
                      proofUrl: draft.proofUrl,
                    }}
                    amount={Math.min(Number(booking.details.advancePayment), Number(booking.total))}
                    note={`Advance · ${booking.bookingNumber}`}
                    onChange={(patch) => {
                      setError("");
                      setDraft((current) => ({ ...current, ...patch }));
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void pay("UPI")}
                    className="inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy
                      ? "Submitting UPI payment…"
                      : `Submit UPI advance · ${inr(Math.min(Number(booking.details.advancePayment), Number(booking.total)))}`}
                  </button>
                </>
              ) : (
                <>
                  <p className="rounded-2xl bg-[var(--background-blue)] px-3 py-3 text-sm text-[var(--text-muted)]">
                    Pay the vendor-required advance of {inr(Math.min(Number(booking.details.advancePayment), Number(booking.total)))} with Razorpay. The remaining balance is due at the hotel.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void payHotelAdvance()}
                    className="inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy ? "Processing advance…" : `Pay hotel advance · ${inr(Math.min(Number(booking.details.advancePayment), Number(booking.total)))}`}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-5">
              {upiEligible ? (
                <div className="mb-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setDraft((current) => ({ ...current, method: "CASH" }));
                    }}
                    className={cn(
                      "h-10 rounded-xl text-xs font-semibold ring-1 transition",
                      draft.method === "CASH"
                        ? "bg-[var(--primary-soft)] text-[var(--primary)] ring-[var(--primary)]"
                        : "bg-white text-slate-600 ring-slate-200",
                    )}
                  >
                    Cash on delivery
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setDraft((current) => ({ ...current, method: "UPI" }));
                    }}
                    className={cn(
                      "h-10 rounded-xl text-xs font-semibold ring-1 transition",
                      draft.method === "UPI"
                        ? "bg-[#f3ebff] text-[#5f259f] ring-[#5f259f]"
                        : "bg-white text-slate-600 ring-slate-200",
                    )}
                  >
                    UPI (PhonePe / QR)
                  </button>
                </div>
              ) : null}
              <PaymentFields
                draft={upiEligible ? draft : { method: "CASH", utr: "", proofFile: null, proofUrl: "" }}
                amount={Number(booking.total)}
                note={booking.bookingNumber}
                onChange={(patch) => {
                  setError("");
                  setDraft((current) => ({ ...current, ...patch }));
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void pay(upiEligible ? draft.method : "CASH")}
                className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy
                  ? upiEligible && draft.method === "UPI"
                    ? "Submitting UPI payment…"
                    : "Confirming…"
                  : upiEligible && draft.method === "UPI"
                    ? `Submit UPI payment · ${inr(booking.total)}`
                    : "Confirm cash on delivery"}
              </button>
            </div>
          )
        ) : null}
        {vendorCanDecide ? (
          rejecting ? (
            <VendorRejectPanel
              busy={busy}
              error={error}
              onCancel={() => setRejecting(false)}
              onConfirm={(payload) => void decide("reject", payload)}
            />
          ) : (
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => void decide("accept")} className="inline-flex h-12 items-center justify-center bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60">
              Accept
            </button>
            <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="inline-flex h-12 items-center justify-center border border-slate-300 text-sm font-semibold text-red-600 disabled:opacity-60">
              Reject
            </button>
          </div>
          )
        ) : null}
        {vendorCanCheckIn ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void setStayStatus("IN_PROGRESS", "Guest checked in")}
            className="mt-5 inline-flex h-12 w-full items-center justify-center bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
          >
            Guest checked in
          </button>
        ) : null}
        {vendorCanVacate && booking.status !== "CONFIRMED" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void setStayStatus("COMPLETED", "Guest vacated")}
            className="mt-3 inline-flex h-12 w-full items-center justify-center bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60"
          >
            Guest vacated — room free
          </button>
        ) : null}
        {!isVendorView && serviceCanCloseWithCode(booking) && booking.completionOtp ? (
          <CustomerCompletionCode code={booking.completionOtp} />
        ) : null}
        {isVendorView && serviceCanCloseWithCode(booking) ? (
          <VendorCompletionForm bookingId={booking.id} busy={busy} onDone={(next) => setBooking(next)} />
        ) : null}
        {canCancel ? (
          <button
            type="button"
            disabled={busy}
            onClick={cancel}
            className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-full border border-red-200 text-sm font-semibold text-[var(--error)] hover:bg-red-50 disabled:opacity-60"
          >
            {busy ? "Cancelling…" : "Cancel booking"}
          </button>
        ) : null}
        {isVendorView && booking.status === "COMPLETED" && (hasExistingRating || existingReview) ? (
          <section id="reviews" className="mt-6 border-t border-slate-200 pt-5">
            <h2 className="text-lg font-semibold text-slate-900">Customer Rating &amp; Review</h2>
            <div className="mt-3 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
              {hasExistingRating ? (
                <p className="text-xl font-bold text-amber-600">
                  {"★".repeat(existingRating)}{"☆".repeat(5 - existingRating)}{" "}
                  <span className="ml-1 text-sm text-slate-700">{existingRating.toFixed(1)} / 5</span>
                </p>
              ) : null}
              {existingReview ? <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{existingReview}</p> : null}
            </div>
          </section>
        ) : null}
        {!isVendorView && booking.status === "COMPLETED" && reviewsUrl ? (
          <ServiceReviewPanel
            bookingId={booking.id}
            reviewsUrl={reviewsUrl}
            token={token}
            initialRating={hasExistingRating ? existingRating : null}
            initialComment={existingReview}
            onSubmitted={(nextRating, nextComment) =>
              setBooking((current) =>
                current
                  ? {
                      ...current,
                      details: {
                        ...(current.details ?? {}),
                        customerRating: nextRating,
                        customerReview: nextComment,
                      },
                    }
                  : current,
              )
            }
          />
        ) : null}
      </article>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-[var(--text-muted)]">{label}</dt>
      <dd className="max-w-[65%] text-right font-medium">{value}</dd>
    </div>
  );
}


function ServiceReviewPanel({
  bookingId,
  reviewsUrl,
  token,
  initialRating = null,
  initialComment = "",
  onSubmitted,
}: {
  bookingId: string;
  reviewsUrl: string;
  token: string;
  initialRating?: number | null;
  initialComment?: string;
  onSubmitted?: (rating: number, comment: string) => void;
}) {
  const [reviews, setReviews] = useState<Array<{
    id: string;
    rating: number;
    comment: string;
    createdAt: string;
    customerName?: string;
  }>>([]);
  const [average, setAverage] = useState(0);
  const [rating, setRating] = useState(initialRating ?? 5);
  const [comment, setComment] = useState(initialComment);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(initialRating != null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (initialRating != null) setSubmitted(true);
  }, [initialRating]);

  async function loadReviews() {
    const result = await api<{
      reviews: typeof reviews;
      averageRating: number;
    }>(reviewsUrl, { token });
    setReviews(result.data?.reviews ?? []);
    setAverage(result.data?.averageRating ?? 0);
  }

  useEffect(() => {
    let active = true;
    api<{ reviews: typeof reviews; averageRating: number }>(
      reviewsUrl,
      { token },
    ).then((result) => {
      if (active) {
        setReviews(result.data?.reviews ?? []);
        setAverage(result.data?.averageRating ?? 0);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [reviewsUrl, token]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = comment.trim();
    if (text.length < 3) {
      setMessage("Please write at least 3 characters.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await api(`/bookings/${bookingId}/reviews`, {
        method: "POST",
        token,
        body: JSON.stringify({ rating, comment: text }),
      });
      setSubmitted(true);
      setMessage("Thank you! Your review was submitted.");
      onSubmitted?.(rating, text);
      await loadReviews();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="reviews" className="mt-6 border-t border-slate-200 pt-5">
      <h2 className="text-lg font-semibold text-slate-900">Service Rating &amp; Reviews</h2>
      <div className="mt-3 rounded-xl bg-slate-50 p-4 text-center">
        <p className="text-2xl font-bold text-amber-500">★ {average.toFixed(1)} / 5</p>
        <p className="text-xs text-slate-500">{reviews.length} customer review{reviews.length === 1 ? "" : "s"}</p>
      </div>

      {!submitted ? (
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4">
          <p className="text-sm font-semibold">Rate your service experience</p>
          <div className="flex gap-2" role="group" aria-label="Service rating">
            {Array.from({ length: 5 }).map((_, index) => (
              <button
                key={index}
                type="button"
                onClick={() => setRating(index + 1)}
                aria-label={`${index + 1} stars`}
                className={`text-3xl ${index < rating ? "text-amber-500" : "text-slate-300"}`}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            required
            minLength={3}
            maxLength={1000}
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Share your experience with this service..."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[var(--primary)] py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Submitting..." : "Submit Review"}
          </button>
        </form>
      ) : initialRating != null ? (
        <div className="mt-4 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="text-sm font-semibold text-slate-900">Your rating</p>
          <p className="mt-1 text-lg text-amber-500">
            {"★".repeat(initialRating)}{"☆".repeat(5 - initialRating)}
          </p>
          {initialComment ? <p className="mt-1.5 text-sm text-slate-700">{initialComment}</p> : null}
        </div>
      ) : null}

      {message ? <p className="mt-3 text-sm text-slate-600">{message}</p> : null}

      <div className="mt-4 space-y-3">
        {reviews.map((review) => (
          <article key={review.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{review.customerName || "Customer"}</span>
              <span className="text-sm text-amber-500">{"★".repeat(Number(review.rating))}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{review.comment}</p>
            <p className="mt-2 text-xs text-slate-400">
              {review.createdAt ? formatIstDate(review.createdAt) : ""}
            </p>
          </article>
        ))}
        {!reviews.length ? <p className="text-sm text-slate-500">No reviews yet.</p> : null}
      </div>
    </section>
  );
}
