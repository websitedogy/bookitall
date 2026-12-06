"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/shared/lib/api";
import { useAuth, useAuthHydrated } from "@/features/auth/store";
import { formatIstDateTime, inr } from "@/shared/lib/format";
import { mediaUrl } from "@/shared/lib/stable-image";

type TripSchedule = {
  id: string;
  fromPlace: string;
  toPlace: string;
  departureAt: string;
  arrivalAt?: string | null;
  seatsOffered: number;
  seatsRemaining: number;
  pricePerSeat: string;
  note: string | null;
  vehicle: {
    name: string;
    category: string;
    color: string;
    seats: number;
    driver?: { id: string; fullName: string; avatarUrl: string | null; verificationStatus: string } | null;
  } | null;
  partner?: { id: string; fullName: string; avatarUrl: string | null; verificationStatus: string } | null;
  driverRating?: { average: number | null; count: number } | null;
};

type TripRequest = {
  id: string;
  seatsRequested: number;
  totalPrice: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  schedule: Omit<TripSchedule, "seatsRemaining">;
};

function dateTime(value: string) {
  return formatIstDateTime(value);
}

export function ScheduledCabTrips({ partnerId, vendor, embedded = false }: { partnerId?: string; vendor?: string; embedded?: boolean }) {
  const authReady = useAuthHydrated();
  const token = useAuth((state) => state.accessToken);
  const user = useAuth((state) => state.user);
  const router = useRouter();
  const schedulePath = partnerId
    ? `/cabs/scheduled?${new URLSearchParams({ partnerId, ...(vendor ? { vendor } : {}) }).toString()}`
    : "/cabs/scheduled";
  const schedulesApiPath = partnerId ? `/cabs/schedules?${new URLSearchParams({ partnerId }).toString()}` : "/cabs/schedules";
  const [trips, setTrips] = useState<TripSchedule[]>([]);
  const [requests, setRequests] = useState<TripRequest[]>([]);
  const [seatCounts, setSeatCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [now, setNow] = useState(0);
  const upcomingTrips = trips.filter(
    (trip) => new Date(trip.departureAt).getTime() > now,
  );

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    const loadRequests =
      token && user?.role === "CUSTOMER"
        ? api<TripRequest[]>("/cabs/schedule-requests/mine", { token })
        : Promise.resolve({ data: [] as TripRequest[] });
    void Promise.all([api<TripSchedule[]>(schedulesApiPath), loadRequests]).then(([tripResult, requestResult]) => {
      if (!active) return;
      setTrips(tripResult.data ?? []);
      setRequests(requestResult.data ?? []);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load scheduled trips.");
    });
    return () => {
      active = false;
    };
  }, [schedulesApiPath, token, user?.role]);

  async function requestSeats(trip: TripSchedule) {
    if (!authReady) return;
    if (!token) {
      router.push(`/login?next=${encodeURIComponent(schedulePath)}`);
      return;
    }
    const seatsRequested = seatCounts[trip.id] ?? 1;
    setBusyId(trip.id);
    setError("");
    try {
      const result = await api<{ id: string }>("/bookings", {
        method: "POST",
        token,
        body: JSON.stringify({
          type: "CAB",
          details: {
            specialScheduleId: trip.id,
            specialScheduleType: "cabs",
            seatsRequested,
          },
        }),
      });
      router.push(result.data?.id ? `/my-bookings/${result.data.id}` : "/my-bookings");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request these seats.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      {embedded ? null : <Link href="/cabs" className="text-sm font-semibold text-[#0f7d6e]">← Cab booking</Link>}
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-[#0f7d6e]">Special Schedule · Cabs</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#12241f]">
        {partnerId ? `Scheduled trips${vendor ? ` by ${vendor}` : " from this cab vendor"}` : "Find a cab already going your way"}
      </h1>
      <p className="mt-2 text-sm text-[#5b6e68]">
        {partnerId
          ? "See the route, departure time, and available seats for this vendor's trips."
          : "Request the seats you need. The cab vendor will confirm or decline your request."}
      </p>

      {error ? <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

      <section className="mt-6 grid gap-4">
        {upcomingTrips.map((trip) => {
          const alreadyRequested = requests.some(
            (request) => request.schedule.id === trip.id && ["PENDING", "ACCEPTED"].includes(request.status),
          );
          return (
            <article key={trip.id} className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-emerald-100">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="grid grid-cols-[24px_1fr] gap-x-3">
                    <div className="flex flex-col items-center pt-1">
                      <span className="h-3 w-3 rounded-full border-[3px] border-emerald-600 bg-white" />
                      <span className="my-1 min-h-7 w-px bg-emerald-200" />
                      <span className="h-3 w-3 rounded-full bg-emerald-600 ring-4 ring-emerald-50" />
                    </div>
                    <div className="space-y-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Pickup · Departure</p>
                        <p className="text-base font-bold text-[#12241f]">{trip.fromPlace}</p>
                        <p className="text-sm text-[#5b6e68]">{dateTime(trip.departureAt)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Destination · Arrival</p>
                        <p className="text-base font-bold text-[#12241f]">{trip.toPlace}</p>
                        <p className="text-sm text-[#5b6e68]">{trip.arrivalAt ? dateTime(trip.arrivalAt) : "Arrival time not provided"}</p>
                      </div>
                      {trip.arrivalAt ? <p className="text-xs font-semibold text-slate-500">Estimated duration: {Math.floor((new Date(trip.arrivalAt).getTime()-new Date(trip.departureAt).getTime())/3600000)}h {Math.floor(((new Date(trip.arrivalAt).getTime()-new Date(trip.departureAt).getTime())%3600000)/60000)}m</p> : null}
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-[#5b6e68]">{trip.vehicle?.name ?? "Cab"} · {trip.vehicle?.category ?? "Vehicle"}</p>
                  {(() => {
                    const driver = trip.vehicle?.driver ?? trip.partner;
                    if (!driver) return null;
                    const rating = trip.driverRating;
                    const hasRating = Boolean(rating && rating.count > 0 && rating.average != null);
                    return (
                      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3">
                        {driver.avatarUrl ? (
                          <img
                            src={mediaUrl(driver.avatarUrl)}
                            alt={driver.fullName}
                            className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-emerald-200"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-lg font-bold text-emerald-800">
                            {driver.fullName?.charAt(0)?.toUpperCase() ?? "D"}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#12241f]">{driver.fullName}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                            {driver.verificationStatus === "VERIFIED" ? (
                              <span className="font-semibold text-emerald-700">✓ Verified Driver</span>
                            ) : (
                              <span className="font-medium text-amber-700">Not Verified</span>
                            )}
                            <span className="text-slate-300">·</span>
                            {hasRating ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                                <span>★</span>
                                <span>{rating!.average!.toFixed(1)}</span>
                                <span className="font-normal text-[#5b6e68]">({rating!.count})</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-[#5b6e68]">
                                <span className="text-amber-500">★</span>
                                <span>No ratings yet</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <p className="font-semibold text-[#0f7d6e]">{inr(trip.pricePerSeat)} <span className="text-sm font-normal text-[#5b6e68]">/ seat</span></p>
              </div>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <label className="text-sm font-medium text-[#12241f]">
                  Seats ({trip.seatsRemaining} available)
                  <select
                    value={Math.min(seatCounts[trip.id] ?? 1, trip.seatsRemaining)}
                    onChange={(event) => setSeatCounts((current) => ({ ...current, [trip.id]: Number(event.target.value) }))}
                    disabled={trip.seatsRemaining < 1 || alreadyRequested}
                    className="ml-2 rounded-xl border border-emerald-100 bg-white px-3 py-2"
                  >
                    {Array.from({ length: Math.min(trip.seatsRemaining, 20) }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
                {alreadyRequested ? (
                  <span className="text-sm font-semibold text-[#0f7d6e]">Request sent</span>
                ) : (
                  <button
                    type="button"
                    disabled={!authReady || trip.seatsRemaining < 1 || busyId === trip.id}
                    onClick={() => void requestSeats(trip)}
                    className="rounded-full bg-[#0f7d6e] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busyId === trip.id
                      ? "Booking…"
                      : !authReady
                        ? "Checking sign-in…"
                        : token
                          ? "Book seats"
                          : "Sign in to book"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {!upcomingTrips.length ? (
          <p className="rounded-2xl bg-[#f3faf7] px-5 py-6 text-sm text-[#5b6e68]">
            {partnerId ? "This cab vendor has no future trips posted right now." : "No future cab trips are posted right now. Check back soon."}
          </p>
        ) : null}
      </section>

      {user?.role === "CUSTOMER" && requests.length ? (
        <section className="mt-10">
          <h2 className="text-xl font-semibold text-[#12241f]">Your seat requests</h2>
          <div className="mt-3 grid gap-3">
            {requests.map((request) => (
              <article key={request.id} className="rounded-2xl bg-[#f3faf7] p-4">
                <p className="font-semibold">{request.schedule.fromPlace} → {request.schedule.toPlace}</p>
                <p className="mt-1 text-sm text-[#5b6e68]">
                  {request.seatsRequested} seat(s) · {inr(request.totalPrice)} · {dateTime(request.schedule.departureAt)}
                </p>
                <p className="mt-1 text-sm font-semibold text-[#0f7d6e]">{request.status.toLowerCase()}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
