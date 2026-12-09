"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/shared/lib/api";
import { useAuth } from "@/features/auth/store";
import { inr } from "@/shared/lib/format";
import { defaultDate } from "@/features/cart/pricing";
import type { Hotel } from "@/shared/types/catalog";

function dateAfter(date: string, days: number) {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() + days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function HotelBookingPanel({ hotel }: { hotel: Hotel }) {
  const token = useAuth((s) => s.accessToken);
  const router = useRouter();
  const rooms = hotel.roomTypes ?? [];
  const [roomTypeId, setRoomTypeId] = useState(rooms[0]?.id ?? "");
  const [checkIn, setCheckIn] = useState(() => defaultDate(0));
  const [checkOut, setCheckOut] = useState(() => defaultDate(1));
  const [roomsCount, setRoomsCount] = useState(1);
  const [guests, setGuests] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const selected = rooms.find((r) => r.id === roomTypeId) ?? rooms[0];
  const maxPerRoom = Math.max(1, Number(selected?.maxGuests ?? 2));
  const totalAvailableRooms = Math.max(1, Number(selected?.totalRooms ?? 1));
  const effectiveRooms = Math.min(Math.max(1, roomsCount), totalAvailableRooms);
  const maxTotalGuests = maxPerRoom * effectiveRooms;
  const effectiveGuests = Math.min(Math.max(1, guests), maxTotalGuests);

  const nights =
    checkIn && checkOut && checkOut > checkIn
      ? Math.max(1, Math.round((new Date(`${checkOut}T00:00:00`).getTime() - new Date(`${checkIn}T00:00:00`).getTime()) / 86400000))
      : 0;
  const subtotal = selected && nights > 0 ? Number(selected.pricePerNight) * nights * effectiveRooms : 0;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selected) {
      setError("No room types available.");
      return;
    }
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (effectiveRooms < 1 || effectiveRooms > totalAvailableRooms) {
      setError(`Choose between 1 and ${totalAvailableRooms} room(s).`);
      return;
    }
    if (effectiveGuests < 1 || effectiveGuests > maxTotalGuests) {
      setError(`This room allows up to ${maxPerRoom} person(s) per room (max ${maxTotalGuests} for ${effectiveRooms} room(s)).`);
      return;
    }
    if (!token) {
      router.push("/login");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const created = await api<{ id: string }>("/bookings", {
        method: "POST",
        token,
        body: JSON.stringify({
          type: "HOTEL",
          details: {
            hotelId: hotel.id,
            roomTypeId: selected.id,
            roomName: selected.name,
            quantity: effectiveRooms,
            checkIn,
            checkOut,
            guests: effectiveGuests,
            children: 0,
          },
        }),
      });
      await api(`/bookings/${created.data?.id}/pay`, {
        method: "POST",
        token,
        body: JSON.stringify({ method: "CASH" }),
      });
      router.push("/my-bookings");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book");
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside className="h-fit rounded-[2rem] bg-[var(--paper)] p-6 shadow-[0_30px_60px_-40px_rgba(20,32,28,0.6)]">
      <p className="text-xs uppercase tracking-[0.2em] text-[var(--teal)]">Reserve</p>
      <h2 className="serif mt-2 text-3xl">Hold the room</h2>
      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <label className="block text-sm">
          Room
          <select
            className="mt-1 w-full rounded-2xl border border-[var(--line)] bg-white px-3 py-3"
            value={roomTypeId}
            onChange={(e) => {
              setRoomTypeId(e.target.value);
              setError("");
            }}
          >
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name} · {inr(room.pricePerNight)} (max {room.maxGuests} guests)
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            Check-in
            <input
              type="date"
              min={defaultDate(0)}
              className="mt-1 w-full rounded-2xl border border-[var(--line)] px-3 py-3"
              value={checkIn}
              onChange={(e) => {
                const nextCheckIn = e.target.value;
                setCheckIn(nextCheckIn);
                if (checkOut <= nextCheckIn) setCheckOut(dateAfter(nextCheckIn, 1));
              }}
            />
          </label>
          <label className="block text-sm">
            Check-out
            <input
              type="date"
              min={checkIn ? dateAfter(checkIn, 1) : defaultDate(1)}
              className="mt-1 w-full rounded-2xl border border-[var(--line)] px-3 py-3"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            Rooms ({totalAvailableRooms} available)
            <select
              className="mt-1 w-full rounded-2xl border border-[var(--line)] bg-white px-3 py-3"
              value={effectiveRooms}
              onChange={(e) => {
                setRoomsCount(Number(e.target.value));
                setError("");
              }}
            >
              {Array.from({ length: totalAvailableRooms }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} room{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Persons (max {maxTotalGuests})
            <select
              className="mt-1 w-full rounded-2xl border border-[var(--line)] bg-white px-3 py-3"
              value={effectiveGuests}
              onChange={(e) => {
                setGuests(Number(e.target.value));
                setError("");
              }}
            >
              {Array.from({ length: maxTotalGuests }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} person{n === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
        </div>
        {selected ? (
          <p className="text-sm text-[var(--ink-soft)]">
            Sleeps up to {selected.maxGuests} per room ({maxTotalGuests} total for {effectiveRooms} room{effectiveRooms === 1 ? "" : "s"}).
            {subtotal > 0 ? ` Estimated ${inr(subtotal)} (${nights} night${nights === 1 ? "" : "s"}) before tax.` : " Tax added at checkout."}
          </p>
        ) : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          disabled={loading || !rooms.length}
          className="w-full rounded-full bg-[var(--teal-dark)] py-3 text-[var(--paper)]"
        >
          {loading ? "Booking…" : "Confirm cash on delivery"}
        </button>
      </form>
    </aside>
  );
}
