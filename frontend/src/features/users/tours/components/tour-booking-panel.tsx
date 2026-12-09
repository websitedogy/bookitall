"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/shared/lib/api";
import { useAuth } from "@/features/auth/store";
import { defaultDate } from "@/features/cart/pricing";
import type { Tour } from "@/shared/types/catalog";

export function TourBookingPanel({ tour }: { tour: Tour }) {
  const token = useAuth((s) => s.accessToken);
  const router = useRouter();
  const maxGroup = tour.groupSize && tour.groupSize > 0 ? tour.groupSize : undefined;
  const [travelers, setTravelers] = useState(() => (maxGroup && maxGroup < 2 ? 1 : 2));
  const [travelDate, setTravelDate] = useState(() => defaultDate(1));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) {
      router.push("/login");
      return;
    }
    if (!Number.isInteger(travelers) || travelers < 1) {
      setError("Travelers must be at least 1");
      return;
    }
    if (maxGroup && travelers > maxGroup) {
      setError(`This tour allows up to ${maxGroup} traveler(s).`);
      return;
    }
    if (!travelDate || travelDate < defaultDate(0)) {
      setError("Travel date cannot be in the past");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const created = await api<{ id: string }>("/bookings", {
        method: "POST",
        token,
        body: JSON.stringify({
          type: "TOUR",
          details: { tourId: tour.id, travelers, travelDate },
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
    <aside className="h-fit rounded-[2rem] bg-[var(--paper)] p-6">
      <h2 className="serif text-3xl">Join this trip</h2>
      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <label className="block text-sm">
          {maxGroup ? `Travelers (max ${maxGroup})` : "Travelers"}
          <input
            type="number"
            min={1}
            max={maxGroup}
            value={travelers}
            onChange={(e) => setTravelers(Number(e.target.value))}
            className="mt-1 w-full rounded-2xl border border-[var(--line)] px-3 py-3"
          />
        </label>
        <label className="block text-sm">
          Date
          <input
            type="date"
            min={defaultDate(0)}
            value={travelDate}
            onChange={(e) => setTravelDate(e.target.value)}
            className="mt-1 w-full rounded-2xl border border-[var(--line)] px-3 py-3"
          />
        </label>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <button disabled={loading} className="w-full rounded-full bg-[var(--teal-dark)] py-3 text-[var(--paper)]">
          {loading ? "Booking…" : "Confirm cash on delivery"}
        </button>
      </form>
    </aside>
  );
}
