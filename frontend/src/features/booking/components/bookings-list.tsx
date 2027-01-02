"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MapPinned, Star } from "lucide-react";
import { api, ApiError } from "@/shared/lib/api";
import { useAuth } from "@/features/auth/store";
import { formatIstDate, formatIstDateTime, inr } from "@/shared/lib/format";
import type { Booking } from "@/shared/types/catalog";
import { VendorRejectPanel } from "@/features/vendors/my-orders/vendor-reject-panel";
import { VendorRouteMap } from "@/features/vendors/my-orders/vendor-route-map";
import { cn } from "@/shared/lib/cn";

export function titleOf(booking: Booking) {
  const details = booking.details ?? {};
  return String(
    details.listingTitle || details.hotelName || details.tourName || details.serviceName || details.vehicleName || booking.type,
  );
}

export function customerNameOf(booking: Booking) {
  const details = booking.details ?? {};
  return String(details.customerName || "").trim();
}

export function customerPhoneOf(booking: Booking) {
  const details = booking.details ?? {};
  return String(details.customerPhone || "").trim();
}

export function serviceLabelOf(booking: Booking) {
  const details = booking.details ?? {};
  const category = String(details.listingCategory || details.category || "").trim();
  if (category && category !== "all") return category.replace(/-/g, " ");
  const title = titleOf(booking);
  const vendor = String(details.vendorName || "").trim();
  if (title && vendor && title.toLowerCase() === vendor.toLowerCase()) {
    return String(booking.type).replaceAll("_", " ").toLowerCase();
  }
  return title;
}

export function stayDatesOf(booking: Booking) {
  const details = booking.details ?? {};
  const inn = String(details.checkIn ?? "").slice(0, 10);
  const out = String(details.checkOut ?? "").slice(0, 10);
  if (!inn || !out) return "";
  return `${inn} → ${out}`;
}

export function formatClockTime(value?: string | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw);
  if (!match) return raw;
  const hour24 = Number(match[1]);
  const minute = match[2];
  if (!Number.isFinite(hour24) || hour24 < 0 || hour24 > 23) return raw;
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

export function hotelStayTimesOf(booking: Booking) {
  if (booking.type !== "HOTEL") return "";
  const details = booking.details ?? {};
  const checkInTime = formatClockTime(details.checkInTime as string | undefined);
  const checkOutTime = formatClockTime(details.checkOutTime as string | undefined);
  if (checkInTime && checkOutTime) return `Check-in ${checkInTime} · Check-out ${checkOutTime}`;
  if (checkInTime) return `Check-in ${checkInTime}`;
  if (checkOutTime) return `Check-out ${checkOutTime}`;
  return "";
}

export function hotelStayDateRange(booking: Booking) {
  const details = booking.details ?? {};
  const inn = String(details.checkIn ?? "").slice(0, 10);
  const out = String(details.checkOut ?? "").slice(0, 10);
  if (!inn || !out) return "";
  const startLabel = formatIstDate(inn) || inn;
  const endLabel = formatIstDate(out) || out;
  const nights = Number(details.nights ?? 0);
  const nightLabel = Number.isFinite(nights) && nights > 0 ? ` (${nights} night${nights === 1 ? "" : "s"})` : "";
  return `${startLabel} → ${endLabel}${nightLabel}`;
}

export function hotelStaySummary(booking: Booking) {
  if (booking.type !== "HOTEL") return "";
  const details = booking.details ?? {};
  const room = String(details.roomName ?? "").trim();
  const rooms = Number(details.quantity ?? 1);
  const guests = Number(details.guests ?? 0);
  const children = Number(details.children ?? 0);
  return [
    room || null,
    Number.isFinite(rooms) && rooms > 0 ? `${rooms} room${rooms === 1 ? "" : "s"}` : null,
    Number.isFinite(guests) && guests > 0 ? `${guests} member${guests === 1 ? "" : "s"}` : null,
    Number.isFinite(children) && children > 0 ? `${children} child${children === 1 ? "" : "ren"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function hotelStatusLabel(booking: Booking) {
  if (booking.type !== "HOTEL") {
    if (booking.status === "CONFIRMED" || booking.status === "ASSIGNED") return "Service Accepted";
    if (booking.status === "IN_PROGRESS") return "Service Started";
    if (booking.status === "COMPLETED") return "Service Completed";
    return "";
  }
  if (booking.status === "CONFIRMED") return "Stay booked";
  if (booking.status === "IN_PROGRESS") return "Guest staying";
  if (booking.status === "COMPLETED") return "Vacated · room free";
  return "";
}

export function serviceCanCloseWithCode(booking: Booking) {
  return (
    booking.type !== "HOTEL" &&
    (booking.status === "CONFIRMED" || booking.status === "ASSIGNED")
  );
}

export function serviceLocationOf(booking: Booking) {
  const details = booking.details ?? {};
  const address = String(details.address || details.pickupAddress || "").trim();
  const drop = String(details.dropAddress || "").trim();
  if (address && drop && drop !== address) return `${address} → ${drop}`;
  return address;
}

function formatDateTime(value?: string | null) {
  return formatIstDateTime(value);
}

function customerRouteUrl(booking: Booking) {
  const details = booking.details ?? {};
  const coordinates = customerCoordinatesOf(booking);
  const destination = coordinates
    ? `${coordinates.lat},${coordinates.lng}`
    : String(details.address || details.pickupAddress || "").trim();
  if (!destination) return "";
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

function customerCoordinatesOf(booking: Booking) {
  const details = booking.details ?? {};
  const lat = Number(details.customerLat);
  const lng = Number(details.customerLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function customerFeedbackOf(booking: Booking) {
  const details = booking.details ?? {};
  const rating = Number(details.customerRating ?? details.rating);
  const review = String(details.customerReview ?? details.review ?? "").trim();
  return {
    rating: Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null,
    review,
  };
}

export function vendorSeesCustomerPhone(booking: Booking) {
  return (
    booking.status === "CONFIRMED" ||
    booking.status === "ASSIGNED" ||
    booking.status === "IN_PROGRESS" ||
    booking.status === "COMPLETED"
  );
}

export function vendorSeesCustomerLocation(booking: Booking) {
  if (booking.status === "CONFIRMED" || booking.status === "ASSIGNED" || booking.status === "IN_PROGRESS" || booking.status === "COMPLETED") {
    return true;
  }
  if (booking.status !== "PENDING" || booking.escalatedToAdmin) return false;
  if (!booking.vendorRespondBy) return true;
  return new Date(booking.vendorRespondBy).getTime() > Date.now();
}

function statusBadgeClass(status: string) {
  if (status === "CONFIRMED" || status === "ASSIGNED" || status === "COMPLETED") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (status === "AWAITING_PAYMENT" || status === "PENDING") {
    return "bg-amber-50 text-amber-700 ring-amber-200";
  }
  if (status === "CANCELLED" || status === "REFUNDED") {
    return "bg-red-50 text-red-600 ring-red-200";
  }
  if (status === "IN_PROGRESS") return "bg-sky-50 text-sky-700 ring-sky-200";
  return "bg-slate-50 text-slate-600 ring-slate-200";
}

function formatDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function vendorOpen(booking: Booking) {
  if (booking.status !== "PENDING" || booking.escalatedToAdmin) return false;
  if (!booking.vendorRespondBy) return true;
  return new Date(booking.vendorRespondBy).getTime() > Date.now();
}

const PAGE_SIZE = 8;

export function BookingsList({
  emptyHint = "No orders",
  scope = "mine",
}: {
  emptyHint?: string;
  scope?: "mine" | "orders";
}) {
  const token = useAuth((s) => s.accessToken);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [routeBooking, setRouteBooking] = useState<Booking | null>(null);

  useEffect(() => {
    setPage(1);
  }, [scope]);

  async function load(nextPage = page) {
    if (!token) return;
    const res = await api<Booking[]>(`/bookings?scope=${scope}&page=${nextPage}&limit=${PAGE_SIZE}`, { token });
    const rows = res.data ?? [];
    const count = res.meta?.total ?? rows.length;
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    if (nextPage > pages) {
      setPage(pages);
      return;
    }
    setBookings(rows);
    setTotal(count);
  }

  useEffect(() => {
    if (!token) return;
    void load(page).catch(() => {
      setBookings([]);
      setTotal(0);
    });
    const timer = window.setInterval(() => void load(page).catch(() => undefined), 4000);
    return () => window.clearInterval(timer);
  }, [token, scope, page]);

  async function decide(id: string, action: "accept" | "reject", payload?: { reason: string; comment: string }) {
    if (!token) return;
    setBusy(id);
    setActionError("");
    try {
      await api(`/bookings/${id}/${action}`, {
        method: "POST",
        token,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      setRejectingId("");
      await load(page);
    } catch (err) {
      setActionError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update booking");
    } finally {
      setBusy("");
    }
  }

  async function stayAction(id: string, status: "IN_PROGRESS" | "COMPLETED", note: string) {
    if (!token) return;
    setBusy(id);
    setActionError("");
    try {
      await api(`/bookings/${id}/status`, { method: "PATCH", token, body: JSON.stringify({ status, note }) });
      await load(page);
    } catch (err) {
      setActionError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update booking");
    } finally {
      setBusy("");
    }
  }

  async function cancelOrder(id: string) {
    if (!token) return;
    if (typeof window !== "undefined" && !window.confirm("Are you sure you want to cancel this booking?")) {
      return;
    }
    setBusy(id);
    setActionError("");
    try {
      await api(`/bookings/${id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          status: "CANCELLED",
          note: scope === "orders" ? "Cancelled by vendor" : "Cancelled by customer",
        }),
      });
      await load(page);
    } catch (err) {
      setActionError(err instanceof ApiError || err instanceof Error ? err.message : "Could not cancel booking");
    } finally {
      setBusy("");
    }
  }

  if (!token) {
    return (
      <div className="px-4 py-6 md:px-0">
        <Link href="/login?next=/my-bookings" className="text-sm font-medium text-[var(--primary)]">
          Sign in
        </Link>
      </div>
    );
  }

  if (!bookings.length) {
    return <p className="px-4 py-8 text-sm text-slate-500 md:px-0">{emptyHint}</p>;
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <div>
      {actionError ? (
        <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">
          {actionError}
        </p>
      ) : null}
      <ul className="space-y-2">
      {bookings.map((booking) => {
        const open = scope === "orders" && vendorOpen(booking);
        const location =
          scope === "orders" && !vendorSeesCustomerLocation(booking) ? "" : serviceLocationOf(booking);
        const customerCoordinates = customerCoordinatesOf(booking);
        const summaryLine = scope === "orders"
          ? [serviceLabelOf(booking), vendorSeesCustomerPhone(booking) ? customerPhoneOf(booking) : ""].filter(Boolean).join(" · ")
          : "";
        const feedback = customerFeedbackOf(booking);
        return (
          <li key={booking.id} className="rounded-2xl border border-slate-200 bg-white shadow-[0_8px_24px_-22px_rgba(15,23,42,0.8)] transition-colors hover:border-slate-300">
            <div className="px-4 py-3.5 md:px-0">
              <Link href={`/my-bookings/${booking.id}`} className="flex items-start justify-between gap-4 hover:opacity-80">
                <div className="min-w-0">
                  <div className="mb-1 flex items-center gap-1.5">
                    <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-blue-700 ring-1 ring-blue-200">
                      {booking.details?.specialScheduleType ? "Special Schedule" : "Service used"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[10px] font-medium capitalize text-slate-500">{serviceLabelOf(booking)}</span>
                  </div>
                  <p className="truncate text-[15px] font-semibold text-slate-900">
                    {scope === "orders" ? customerNameOf(booking) || serviceLabelOf(booking) : titleOf(booking)}
                  </p>
                  {summaryLine ? <p className="mt-0.5 truncate text-xs text-slate-500">{summaryLine}</p> : null}
                  {booking.details?.specialScheduleType ? (
                    <p className="mt-1 text-[12px] text-slate-600">
                      {String(booking.details.pickupLabel ?? booking.details.fromPlace ?? "")} → {String(booking.details.dropLabel ?? booking.details.toPlace ?? "")}
                      {booking.details.seatsRequested ? ` · ${String(booking.details.seatsRequested)} seat${Number(booking.details.seatsRequested) === 1 ? "" : "s"}` : ""}
                    </p>
                  ) : null}
                  {booking.type !== "HOTEL" && booking.scheduledAt ? (
                    <p className="mt-1 text-[11px] font-medium text-emerald-700">
                      Scheduled: {formatDateTime(booking.scheduledAt)}
                    </p>
                  ) : null}
                  {scope === "orders" && location ? (
                    <p className="mt-1 line-clamp-2 text-[12px] text-slate-600">{location}</p>
                  ) : null}
                  {stayDatesOf(booking) ? (
                    <p className="mt-1 text-[12px] text-slate-600">
                      Stay {hotelStayDateRange(booking) || stayDatesOf(booking)}
                    </p>
                  ) : null}
                  {hotelStayTimesOf(booking) ? (
                    <p className="mt-0.5 text-[11px] text-slate-500">{hotelStayTimesOf(booking)}</p>
                  ) : null}
                  {hotelStaySummary(booking) ? (
                    <p className="mt-0.5 text-[12px] text-slate-500">{hotelStaySummary(booking)}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[15px] font-semibold text-slate-900">{inr(booking.total)}</p>
                  <span className={cn("mt-1.5 inline-flex rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ring-1", statusBadgeClass(booking.status))}>
                    {booking.escalatedToAdmin && booking.status === "PENDING"
                      ? "Admin"
                      : hotelStatusLabel(booking) || booking.status.replaceAll("_", " ")}
                  </span>
                </div>
              </Link>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex shrink-0 whitespace-nowrap text-[9px] font-bold text-slate-900">
                    Booking No · {booking.bookingNumber}
                  </span>
                  {booking.createdAt ? <p className="text-[11px] text-slate-500">{formatDateTime(booking.createdAt)}</p> : null}
                </div>
                {scope === "orders" && location ? (
                  customerCoordinates ? (
                    <button
                      type="button"
                      aria-label="Open route to customer"
                      onClick={() => setRouteBooking(booking)}
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                    >
                      <MapPinned className="h-4 w-4" />
                      Navigate
                    </button>
                  ) : customerRouteUrl(booking) ? (
                    <a
                      href={customerRouteUrl(booking)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                    >
                      <MapPinned className="h-4 w-4" />
                      Navigate
                    </a>
                  ) : null
                ) : null}
              </div>
              {(feedback.rating || feedback.review) ? (
                <div className="mt-3 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {feedback.rating ? `${feedback.rating.toFixed(1)} / 5` : "Review"}
                    <span className="font-normal text-slate-400">
                      {scope === "orders" ? "Customer feedback" : "Your rating"}
                    </span>
                  </div>
                  {feedback.review ? <p className="mt-1 text-[12px] leading-5 text-slate-600">{feedback.review}</p> : null}
                </div>
              ) : scope === "mine" && booking.status === "COMPLETED" ? (
                <div className="mt-3 border-t border-slate-100 pt-2.5">
                  <Link
                    href={`/my-bookings/${booking.id}#reviews`}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-amber-50 px-4 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                  >
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    Rate &amp; Review Service
                  </Link>
                </div>
              ) : null}
              {open ? (
                rejectingId === booking.id ? (
                  <VendorRejectPanel
                    busy={busy === booking.id}
                    onCancel={() => setRejectingId("")}
                    onConfirm={(payload) => void decide(booking.id, "reject", payload)}
                  />
                ) : (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busy === booking.id}
                    onClick={() => void decide(booking.id, "accept")}
                    className="inline-flex h-9 flex-1 items-center justify-center bg-[var(--primary)] text-xs font-semibold text-white disabled:opacity-60"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busy === booking.id}
                    onClick={() => setRejectingId(booking.id)}
                    className="inline-flex h-9 flex-1 items-center justify-center border border-slate-300 text-xs font-semibold text-red-600 disabled:opacity-60"
                  >
                    Reject
                  </button>
                </div>
                )
              ) : null}
              {scope === "orders" && booking.type === "HOTEL" && booking.status === "CONFIRMED" ? (
                <button
                  type="button"
                  disabled={busy === booking.id}
                  onClick={() => void stayAction(booking.id, "IN_PROGRESS", "Guest checked in")}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center bg-[var(--primary)] text-xs font-semibold text-white disabled:opacity-60"
                >
                  Guest checked in
                </button>
              ) : null}
              {scope === "orders" && booking.type === "HOTEL" && booking.status === "IN_PROGRESS" ? (
                <button
                  type="button"
                  disabled={busy === booking.id}
                  onClick={() => void stayAction(booking.id, "COMPLETED", "Guest vacated")}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center bg-[var(--primary)] text-xs font-semibold text-white disabled:opacity-60"
                >
                  Guest vacated — room free
                </button>
              ) : null}
              {((scope === "orders" && ["PENDING", "CONFIRMED", "ASSIGNED", "IN_PROGRESS"].includes(booking.status)) ||
                (scope === "mine" && ["AWAITING_PAYMENT", "PENDING", "CONFIRMED", "ASSIGNED", "IN_PROGRESS"].includes(booking.status))) ? (
                <button
                  type="button"
                  disabled={busy === booking.id}
                  onClick={() => void cancelOrder(booking.id)}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  {busy === booking.id ? "Cancelling…" : "Cancel booking"}
                </button>
              ) : null}
              {booking.type !== "HOTEL" && booking.serviceStartedAt ? <ServiceDuration booking={booking} /> : null}
              {scope === "mine" && serviceCanCloseWithCode(booking) && booking.completionOtp ? (
                <CustomerCompletionCode code={booking.completionOtp} />
              ) : null}
              {scope === "orders" && serviceCanCloseWithCode(booking) ? (
                <VendorCompletionForm bookingId={booking.id} busy={busy === booking.id} onDone={() => void load(page)} />
              ) : null}
              {scope === "orders" && booking.type !== "HOTEL" && booking.status === "IN_PROGRESS" ? (
                <VendorServiceCompleteButton bookingId={booking.id} busy={busy === booking.id} onDone={() => void load(page)} />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-0">
          <p className="text-xs text-slate-500">
            {from}–{to} of {total}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-xs font-semibold ring-1 ring-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs font-medium text-slate-600">
              {page} / {pages}
            </span>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => setPage((value) => Math.min(pages, value + 1))}
              className="inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-xs font-semibold ring-1 ring-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
      {routeBooking ? (
        <VendorRouteMap
          destination={customerCoordinatesOf(routeBooking)!}
          address={serviceLocationOf(routeBooking)}
          externalUrl={customerRouteUrl(routeBooking)}
          onClose={() => setRouteBooking(null)}
        />
      ) : null}
    </div>
  );
}

function ServiceDuration({ booking }: { booking: Booking }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (booking.status === "COMPLETED" || !booking.serviceStartedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [booking.status, booking.serviceStartedAt]);
  if (!booking.serviceStartedAt) return null;
  const start = new Date(booking.serviceStartedAt).getTime();
  const end = booking.completedAt ? new Date(booking.completedAt).getTime() : now;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const total = Math.floor((end - start) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return (
    <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
      <div className="min-w-0">
        <p className="font-semibold text-slate-500">SERVICE STARTED</p>
        <p className="mt-1 break-words font-semibold text-slate-800">{formatDateTime(booking.serviceStartedAt)}</p>
      </div>
      {booking.completedAt ? (
        <div className="min-w-0">
          <p className="font-semibold text-emerald-700">SERVICE COMPLETED</p>
          <p className="mt-1 break-words font-semibold text-slate-800">{formatDateTime(booking.completedAt)}</p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">Duration: {h > 0 ? `${h}h ` : ""}{m}m {sec}s</p>
        </div>
      ) : (
        <div className="min-w-0">
          <p className="font-semibold text-emerald-700">SERVICE DURATION</p>
          <p className="mt-1 font-semibold text-emerald-700">{h > 0 ? `${h}h ` : ""}{m}m {sec}s</p>
        </div>
      )}
    </div>
  );
}

export function VendorServiceCompleteButton({
  bookingId, busy = false, onDone,
}: {
  bookingId: string; busy?: boolean; onDone: () => void;
}) {
  const token = useAuth((s) => s.accessToken);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  async function finish() {
    if (!token) return;
    setSending(true); setError("");
    try {
      await api<Booking>(`/bookings/${bookingId}/complete`, {
        method: "POST", token,
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not complete service");
    } finally { setSending(false); }
  }
  return <div className="mt-3">
    <button type="button" disabled={busy || sending} onClick={() => void finish()}
      className="inline-flex h-10 w-full items-center justify-center rounded-full bg-[var(--primary)] text-xs font-semibold text-white disabled:opacity-60">
      {sending ? "Completing…" : "Service Completed"}
    </button>
    {error ? <p className="mt-2 text-xs text-[var(--error)]">{error}</p> : null}
  </div>;
}

export function CustomerCompletionCode({ code }: { code: string }) {
  return (
    <div className="mt-3 rounded-2xl bg-[#f3faf7] px-3 py-3 ring-1 ring-[#d7efe6]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e]">Completion code</p>
      <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.35em] text-[#12241f]">{code}</p>
      <p className="mt-1 text-[12px] leading-5 text-[#5b6e68]">Tell this to the vendor when the work is finished.</p>
    </div>
  );
}

export function VendorCompletionForm({
  bookingId,
  busy = false,
  onDone,
}: {
  bookingId: string;
  busy?: boolean;
  onDone: (booking: Booking) => void;
}) {
  const token = useAuth((s) => s.accessToken);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function submit() {
    if (!token || code.length !== 4) return;
    setSending(true);
    setError("");
    try {
      const res = await api<Booking>(`/bookings/${bookingId}/start`, {
        method: "POST",
        token,
        body: JSON.stringify({ otp: code }),
      });
      if (res.data) onDone(res.data);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not close this service");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mt-3 rounded-2xl bg-[#f6f1e8] px-3 py-3 ring-1 ring-[#eadfcd]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7a6a52]">Customer code</p>
      <p className="mt-1 text-[12px] leading-5 text-[#5b6e68]">Ask the customer for the 4-digit code when the work is finished.</p>
      <div className="mt-2 flex gap-2">
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          maxLength={4}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
          placeholder="0000"
          className="h-10 w-24 rounded-xl border border-[#eadfcd] bg-white text-center font-mono text-lg font-semibold tracking-[0.28em] text-[#12241f]"
        />
        <button
          type="button"
          disabled={busy || sending || code.length !== 4}
          onClick={() => void submit()}
          className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-semibold text-white disabled:opacity-60"
        >
          {sending ? "Verifying…" : "Verify OTP & Start Service"}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-[var(--error)]">{error}</p> : null}
    </div>
  );
}
