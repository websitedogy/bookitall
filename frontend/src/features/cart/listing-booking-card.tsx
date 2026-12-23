"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, Loader2, LocateFixed, MapPin, X } from "lucide-react";
import { useAuth } from "@/features/auth/store";
import { useCart } from "@/features/cart/store";
import { PickupMapPicker } from "@/features/cart/pickup-map-picker";
import { defaultDate, defaultSlot, pad } from "@/features/cart/pricing";
import { inr, priceUnitWord } from "@/shared/lib/format";
import { getExactPosition, getQuickPosition, locateExactPlace, writeSavedLocation } from "@/shared/lib/geo";
import { withStateDetails } from "@/shared/lib/format-address";

export type BookableRoom = {
  name: string;
  rate: number;
  guests: string;
  available: string;
};

export type BookableListing = {
  id: string;
  title: string;
  vendor: string;
  location: string;
  image: string;
  categoryId: string;
  category: string;
  unitPrice?: number | null;
  price?: string;
  priceUnit?: string;
  extraGuestCharge?: number;
  childPolicy?: string;
  maxGuests?: number;
  maxGroupSize?: number;
  bookable?: boolean;
  status?: string;
  rooms?: BookableRoom[];
  details?: { key: string; label: string; value: string }[];
};

function dateAfter(date: string, days: number) {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() + days);
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function soonSlot() {
  const d = new Date();
  d.setMinutes(d.getMinutes() + 30);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ListingBookingCard({ listing }: { listing: BookableListing }) {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const addItem = useCart((s) => s.addItem);
  const rooms = listing.rooms ?? [];
  const servicesRaw = listing.details?.find((item) =>
    ["servicesoffered", "services_offered"].includes(item.key.replace(/[^a-z]/gi, "").toLowerCase())
  )?.value ?? "";
  const pricingRaw =
    listing.details?.find((item) => ["servicePricing", "products", "foodTypes"].includes(item.key))?.value ?? "";
  let servicePrices: { name: string; amount: number }[] = [];
  try {
    const parsed = JSON.parse(pricingRaw);
    if (Array.isArray(parsed)) {
      servicePrices = parsed
        .filter((item) => item && typeof item.name === "string" && Number(item.amount ?? item.price) > 0)
        .map((item) => ({ name: item.name.trim(), amount: Number(item.amount ?? item.price) }));
    }
  } catch {}
  if (!servicePrices.length && servicesRaw) {
    servicePrices = servicesRaw.split(/[,;\n]+/).map((entry) => {
      const match = entry.trim().match(/^(.*?)\s*₹\s*([\d.,]+)$/);
      return match ? { name: match[1].trim(), amount: Number(match[2].replace(/,/g, "")) } : null;
    }).filter((item): item is { name: string; amount: number } => Boolean(item && item.name && item.amount > 0));
  }
  const serviceOptions = servicePrices.length
    ? servicePrices.map((item) => item.name)
    : servicesRaw.split(/[,;\n]+/).map((v) => v.trim()).filter(Boolean);
  const [selectedService, setSelectedService] = useState(serviceOptions[0] ?? "");
  const selectedServicePrice = servicePrices.find((item) => item.name === selectedService)?.amount;
  const [roomName, setRoomName] = useState(rooms[0]?.name ?? "");
  const selectedRoom = rooms.find((room) => room.name === roomName) ?? rooms[0];
  const defaultPrice = selectedServicePrice ?? listing.unitPrice ?? (listing.price ? Number(listing.price) : 0);
  const unitPrice = selectedRoom?.rate || defaultPrice;
  const canBook = Boolean(listing.bookable && unitPrice > 0);
  const isHotel = listing.categoryId === "hotels" || listing.categoryId === "homestay" || listing.categoryId === "homestays";
  const advancePayment = isHotel
    ? Number(listing.details?.find((item) => item.key === "advancePayment")?.value?.replace(/[^0-9.]/g, "") ?? 0)
    : 0;
  const isTour = listing.categoryId === "tours";
  const isCab = listing.categoryId === "cabs";
  const isStay = isHotel || isTour;

  const availableRooms = Math.max(1, parseInt(String(selectedRoom?.available ?? "1"), 10) || 1);
  const maxPerRoom = Math.max(1, parseInt(String(selectedRoom?.guests ?? listing.maxGuests ?? "2"), 10) || 2);
  const childrenAllowed = !/not\s*allowed|no\s*children/i.test(listing.childPolicy ?? "");
  const [roomsCount, setRoomsCount] = useState(1);
  const effectiveRoomsCount = Math.min(Math.max(1, roomsCount), availableRooms);
  const maxTotalPersons = maxPerRoom * effectiveRoomsCount;
  const maxTravelers = listing.maxGroupSize && listing.maxGroupSize > 0 ? listing.maxGroupSize : 50;
  const [travelers, setTravelers] = useState(1);

  const [scheduledAt, setScheduledAt] = useState(defaultSlot(1));
  const [checkIn, setCheckIn] = useState(isHotel ? "" : defaultDate(1));
  const [checkOut, setCheckOut] = useState(isHotel ? "" : defaultDate(2));
  const [address, setAddress] = useState("");
  const [houseNumber, setHouseNumber] = useState("");
  const [stateName, setStateName] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [dropAddress, setDropAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guests, setGuests] = useState("1");
  const [hasChildren, setHasChildren] = useState<"" | "yes" | "no">(childrenAllowed ? "" : "no");
  const [childrenCount, setChildrenCount] = useState("");
  const [hotelStep, setHotelStep] = useState<"rooms" | "guest">("rooms");
  const guestFilled = useRef(false);
  const [formError, setFormError] = useState("");
  const [phase, setPhase] = useState<"idle" | "ask" | "locating" | "map" | "choose" | "schedule">("idle");
  const [pickingTime, setPickingTime] = useState(false);
  const bookingMode = useRef<"now" | "schedule">("now");
  const [gpsState, setGpsState] = useState<"idle" | "detecting" | "detected">("idle");
  const [customerLat, setCustomerLat] = useState<number | null>(null);
  const [customerLng, setCustomerLng] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const moveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (guestFilled.current || !user) return;
    guestFilled.current = true;
    if (user.fullName) setGuestName(user.fullName);
    const digits = (user.phone || "").replace(/\D/g, "").slice(-10);
    if (digits) setGuestPhone(digits);
  }, [user]);

  const effectiveGuests = Math.min(Math.max(1, Number(guests) || 1), maxTotalPersons);
  const remainingForChildren = Math.max(0, maxTotalPersons - effectiveGuests);
  const effectiveHasChildren: "" | "yes" | "no" = !childrenAllowed
    ? "no"
    : hasChildren === "yes" && remainingForChildren < 1
      ? "no"
      : hasChildren;
  const effectiveChildrenCount =
    effectiveHasChildren === "yes"
      ? String(Math.min(Math.max(1, Number(childrenCount) || 1), Math.max(1, remainingForChildren)))
      : "";

  const stayQuote = (() => {
    if (!isHotel || !checkIn || !checkOut) return null;
    const nights = Math.round((new Date(`${checkOut}T00:00:00`).getTime() - new Date(`${checkIn}T00:00:00`).getTime()) / 86400000);
    if (!Number.isFinite(nights) || nights < 1) return null;
    const roomTotal = unitPrice * nights * effectiveRoomsCount;
    return { nights, roomsCount: effectiveRoomsCount, roomTotal, total: roomTotal };
  })();
  const estimate = stayQuote?.total ?? (isTour ? unitPrice * travelers : unitPrice);

  function exactAddress() {
    return withStateDetails(houseNumber, stateName, isCab ? pickupAddress || address : address);
  }

  function toCartItem(when: string, extras?: { address?: string; lat?: number; lng?: number }) {
    if (isHotel && new Date(`${checkOut}T00:00:00`).getTime() <= new Date(`${checkIn}T00:00:00`).getTime()) {
      throw new Error("Check-out must be after check-in");
    }
    const parsedGuests = Math.max(1, effectiveGuests);
    const parsedChildren = childrenAllowed && effectiveHasChildren === "yes" ? Math.max(1, Number(effectiveChildrenCount) || 1) : 0;
    return {
      listingId: listing.id,
      title: listing.title,
      vendor: listing.vendor,
      location: listing.location,
      image: listing.image,
      categoryId: listing.categoryId,
      category: listing.category,
      unitPrice,
      priceUnit: listing.priceUnit || "",
      quantity: isHotel ? effectiveRoomsCount : 1,
      scheduledAt: isHotel ? undefined : when,
      address: isHotel || isTour ? extras?.address || exactAddress() || undefined : exactAddress(),
      notes: [
        selectedRoom ? `${selectedRoom.name} · ${effectiveRoomsCount} room${effectiveRoomsCount === 1 ? "" : "s"} · max ${selectedRoom.guests} persons/room` : "",
        selectedService ? `Selected service: ${selectedService}` : "",
        isHotel ? (parsedChildren > 0 ? `Children: ${parsedChildren}` : "Children: none") : "",
        notes,
      ].filter(Boolean).join("\n"),
      guestName: isHotel ? guestName.trim() : undefined,
      guestPhone: isHotel ? guestPhone.replace(/\D/g, "").slice(-10) : undefined,
      guests: isHotel ? parsedGuests : undefined,
      children: isHotel ? parsedChildren : undefined,
      roomName: isHotel ? selectedRoom?.name : undefined,
      includedGuests: isHotel ? maxPerRoom : undefined,
      maxRooms: isHotel ? availableRooms : undefined,
      childPolicy: isHotel ? listing.childPolicy : undefined,
      extraGuestCharge: isHotel ? listing.extraGuestCharge || 0 : undefined,
      advancePayment: isHotel ? advancePayment : undefined,
      checkIn: isHotel ? checkIn : undefined,
      checkOut: isHotel ? checkOut : undefined,
      travelers: isTour ? travelers : undefined,
      selectedService: !isStay && !isCab && selectedService ? selectedService : undefined,
      pickupAddress: isCab ? exactAddress() : undefined,
      dropAddress: isCab ? dropAddress : undefined,
      customerLat: extras?.lat,
      customerLng: extras?.lng,
    };
  }

  function goCheckout(when: string) {
    try {
      setFormError("");
      if (!isStay && !houseNumber.trim() && !stateName.trim()) {
        setFormError("Add house / flat number or state.");
        return;
      }
      if (!isStay && !exactAddress().trim()) {
        setFormError("Add house / flat number and the service location first.");
        return;
      }
      addItem(
        toCartItem(when, {
          lat: customerLat ?? undefined,
          lng: customerLng ?? undefined,
        }),
      );
      router.push("/checkout");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not book");
    }
  }

  async function applyCoords(lat: number, lng: number, persistGps = false) {
    setCustomerLat(lat);
    setCustomerLng(lng);
    setResolving(true);
    let full = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    try {
      const place = await locateExactPlace(lat, lng);
      full = place.full || [place.line1, place.line2].filter(Boolean).join(", ") || full;
      if (place.houseNumber?.trim()) setHouseNumber(place.houseNumber);
      if (place.state?.trim()) setStateName(place.state);
      if (persistGps) writeSavedLocation({ ...place, lat, lng, source: "gps" });
    } catch {
      if (persistGps) writeSavedLocation({ line1: full, line2: "", full, lat, lng, source: "gps" });
    }
    setAddress(full);
    if (isCab) setPickupAddress(full);
    setResolving(false);
    return { lat, lng, address: full };
  }

  async function captureLiveLocation() {
    const pos = await getExactPosition(12000).catch((error) => {
      if ((error as { code?: number })?.code === 1) throw error;
      return getQuickPosition(6000);
    });
    return applyCoords(pos.coords.latitude, pos.coords.longitude, true);
  }

  function onMapMoved(lat: number, lng: number) {
    if (moveTimer.current) window.clearTimeout(moveTimer.current);
    moveTimer.current = window.setTimeout(() => {
      void applyCoords(lat, lng);
    }, 450);
  }

  function openLocationPopup() {
    setFormError("");
    setPhase("ask");
  }

  function startHotel(mode: "now" | "schedule") {
    setFormError("");
    if (mode === "now") {
      setCheckIn(defaultDate(0));
      setCheckOut(defaultDate(1));
    }
    setHotelStep("guest");
  }

  function startTimed(mode: "now" | "schedule") {
    setFormError("");
    if (mode === "schedule" && !pickingTime) {
      setPickingTime(true);
      setScheduledAt(defaultSlot(1));
      return;
    }
    if (mode === "schedule") {
      const when = new Date(scheduledAt);
      if (!scheduledAt || Number.isNaN(when.getTime())) {
        setFormError(isTour ? "Pick a travel date." : "Pick a date and time.");
        return;
      }
      if (!isTour && when.getTime() < Date.now() + 15 * 60 * 1000) {
        setFormError("Pick a time at least 15 minutes from now.");
        return;
      }
    } else if (isTour) {
      setScheduledAt(`${defaultDate(0)}T10:00`);
    }
    bookingMode.current = mode;
    openLocationPopup();
  }

  function finishService() {
    goCheckout(bookingMode.current === "schedule" ? scheduledAt : soonSlot());
  }

  function bookHotel() {
    setFormError("");
    if (!checkIn || !checkOut || !stayQuote) {
      setFormError("Choose check-in and check-out. The charge follows those dates.");
      return;
    }
    if (!guestName.trim()) {
      setFormError("Enter your name.");
      return;
    }
    const phone = guestPhone.replace(/\D/g, "").slice(-10);
    if (!/^\d{10}$/.test(phone)) {
      setFormError("Enter a 10-digit mobile number.");
      return;
    }
    if (effectiveRoomsCount < 1 || effectiveRoomsCount > availableRooms) {
      setFormError(`Choose between 1 and ${availableRooms} room(s).`);
      return;
    }
    const count = effectiveGuests;
    if (!Number.isInteger(count) || count < 1) {
      setFormError("Enter at least 1 member.");
      return;
    }
    if (childrenAllowed && effectiveHasChildren !== "yes" && effectiveHasChildren !== "no") {
      setFormError("Say if any children are staying.");
      return;
    }
    const childCount = childrenAllowed && effectiveHasChildren === "yes" ? Number(effectiveChildrenCount) : 0;
    if (childrenAllowed && effectiveHasChildren === "yes" && (!Number.isInteger(childCount) || childCount < 1)) {
      setFormError("Enter how many children.");
      return;
    }
    if (count + childCount > maxTotalPersons) {
      setFormError(
        `This room allows up to ${maxPerRoom} person(s) per room (max ${maxTotalPersons} total for ${effectiveRoomsCount} room(s)).`,
      );
      return;
    }
    try {
      addItem(toCartItem(scheduledAt));
      router.push("/checkout");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not book");
    }
  }

  function stayCheckout() {
    const loc = exactAddress().trim();
    if (!houseNumber.trim() && !stateName.trim()) {
      setFormError("Add house / flat number or state so the vendor can find the location.");
      return;
    }
    if (!loc) {
      setFormError("Add the area and city too.");
      return;
    }
    addItem(
      toCartItem(scheduledAt, {
        address: loc,
        lat: customerLat ?? undefined,
        lng: customerLng ?? undefined,
      }),
    );
    router.push("/checkout");
  }

  async function detectLocation() {
    setFormError("");
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setGpsState("idle");
      setFormError("Location requires HTTPS, or enter house / flat details below.");
      setPhase("ask");
      return;
    }
    setGpsState("detecting");
    setPhase("ask");
    try {
      await captureLiveLocation();
      setGpsState("detected");
    } catch (error) {
      setGpsState("idle");
      const code = (error as { code?: number })?.code;
      if (code === 1) {
        setFormError("Allow location permission in your browser settings, or enter house / flat details below.");
      } else {
        setFormError(isStay ? "Turn on location, or enter house / flat details below." : "Turn on location so we can send the vendor to you.");
      }
      setPhase("ask");
    }
  }

  function confirmMapLocation() {
    try {
      setFormError("");
      if (!houseNumber.trim() && !stateName.trim()) {
        setFormError("Add house / flat number or state so the vendor can find the location.");
        return;
      }
      if (isStay) {
        stayCheckout();
        return;
      }
      finishService();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not book");
    }
  }

  if (listing.status && listing.status !== "ACCEPTED") {
    return (
      <p className="mt-4 text-sm text-[var(--text-muted)]">
        {listing.status === "HOLD" ? "This vendor is on hold, so the listing cannot be booked." : "This listing is not live yet, so it cannot be booked."}
      </p>
    );
  }

  if (!canBook) {
    return <p className="mt-4 text-sm text-[var(--text-muted)]">This listing has no bookable price yet.</p>;
  }

  if (isStay) {
    return (
      <div className="space-y-3">
        {isHotel && hotelStep === "guest" ? (
          <div className="space-y-3">
            <button type="button" onClick={() => setHotelStep("rooms")} className="text-[12px] font-semibold text-[#0f766e]">
              ← Rooms
            </button>
            <p className="text-sm font-semibold text-[#12241f]">{selectedRoom?.name || "Room"} · {inr(unitPrice)} per night</p>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Check-in">
                <input
                  type="date"
                  value={checkIn}
                  min={defaultDate(0)}
                  onChange={(e) => {
                    const nextIn = e.target.value;
                    setCheckIn(nextIn);
                    if (nextIn && (!checkOut || checkOut <= nextIn)) {
                      setCheckOut(dateAfter(nextIn, 1));
                    }
                  }}
                  className={stayInput}
                />
              </Field>
              <Field label="Check-out">
                <input
                  type="date"
                  value={checkOut}
                  min={checkIn ? dateAfter(checkIn, 1) : defaultDate(1)}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className={stayInput}
                />
              </Field>
            </div>
            <Field label="Your name">
              <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Your name" className={stayInput} />
            </Field>
            <Field label="Mobile">
              <input
                inputMode="numeric"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit number"
                className={stayInput}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={`Rooms (${availableRooms} available)`}>
                <select
                  value={effectiveRoomsCount}
                  onChange={(e) => {
                    setRoomsCount(Number(e.target.value));
                    setFormError("");
                  }}
                  className={stayInput}
                >
                  {Array.from({ length: availableRooms }, (_, index) => index + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} room{n === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Members (max ${maxTotalPersons})`}>
                <select
                  value={effectiveGuests}
                  onChange={(e) => {
                    setGuests(e.target.value);
                    setFormError("");
                  }}
                  className={stayInput}
                >
                  {Array.from({ length: maxTotalPersons }, (_, index) => index + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} member{n === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="text-[11px] font-medium text-[#5b6e68]">
              Vendor allows up to {maxPerRoom} person{maxPerRoom === 1 ? "" : "s"} per room ({maxTotalPersons} total for {effectiveRoomsCount} room{effectiveRoomsCount === 1 ? "" : "s"}).
            </p>
            {childrenAllowed ? (
              <>
                <div>
                  <p className="text-[12px] font-medium text-[#5b6e68]">Children staying?</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(
                      [
                        ["no", "No"],
                        ["yes", "Yes"],
                      ] as const
                    ).map(([id, label]) => {
                      const disabledYes = id === "yes" && remainingForChildren < 1;
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={disabledYes}
                          onClick={() => {
                            setHasChildren(id);
                            if (id === "no") setChildrenCount("");
                            else if (!childrenCount) setChildrenCount("1");
                            setFormError("");
                          }}
                          className={`h-11 rounded-xl text-sm font-semibold ring-1 disabled:opacity-45 ${
                            effectiveHasChildren === id ? "bg-[#f3faf7] text-[#0f3d38] ring-[#0f766e]" : "bg-white text-[#12241f] ring-[#eadfcd]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {remainingForChildren < 1 ? (
                    <p className="mt-1 text-[11px] text-[#7a6a52]">
                      Room capacity is full. Reduce members or select more rooms to include children.
                    </p>
                  ) : null}
                </div>
                {effectiveHasChildren === "yes" ? (
                  <Field label="How many children">
                    <select
                      value={effectiveChildrenCount}
                      onChange={(e) => {
                        setChildrenCount(e.target.value);
                        setFormError("");
                      }}
                      className={stayInput}
                    >
                      {Array.from(
                        { length: Math.max(1, remainingForChildren) },
                        (_, index) => index + 1,
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n} child{n === 1 ? "" : "ren"}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
              </>
            ) : (
              <p className="rounded-xl bg-[#fbf9f4] px-3 py-2 text-[12px] text-[#7a6a52] ring-1 ring-[#eadfcd]">
                Children are not allowed at this property.
              </p>
            )}
            <Field label="Notes">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any special request" className={stayInput} />
            </Field>
            <div className="rounded-2xl bg-[#f6f1e8] px-3.5 py-3 ring-1 ring-[#eadfcd]">
              {stayQuote ? (
                <>
                  <p className="text-[13px] text-[#5b6e68]">
                    {stayQuote.nights} night{stayQuote.nights === 1 ? "" : "s"} × {effectiveRoomsCount} room{effectiveRoomsCount === 1 ? "" : "s"} × {inr(unitPrice)}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#0f3d38]">Charge {inr(stayQuote.total)} before tax</p>
                  {advancePayment > 0 ? (
                    <p className="mt-1 text-[12px] font-semibold text-[#8a5a12]">Advance payment {inr(advancePayment)}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-[13px] text-[#5b6e68]">Choose check-in and check-out. The charge follows those dates.</p>
              )}
            </div>
            {formError ? <p className="text-sm text-[var(--error)]">{formError}</p> : null}
            <button type="button" onClick={bookHotel} className={stayBtn}>
              {stayQuote ? `Continue to checkout · ${inr(stayQuote.total)}` : "Continue to checkout"}
            </button>
          </div>
        ) : (
          <>
            {isHotel && rooms.length ? null : <PriceLine unitPrice={unitPrice} priceUnit={listing.priceUnit} />}
            {isHotel && rooms.length ? (
              <div className="space-y-2">
                {rooms.map((room) => {
                  const active = room.name === (selectedRoom?.name ?? "");
                  return (
                    <button
                      key={room.name}
                      type="button"
                      onClick={() => setRoomName(room.name)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left ring-1 ${active ? "bg-white ring-[#0f3d38]" : "bg-[#fbf9f4] ring-[#efe6d4]"}`}
                    >
                      <span>
                        <span className="block text-sm font-semibold text-[#12241f]">{room.name}</span>
                        <span className="mt-0.5 block text-[12px] text-[#7a6a52]">{room.guests} members · {room.available} available</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-base font-semibold text-[#0f3d38]">{inr(room.rate)}</span>
                        <span className="block text-[11px] text-[#7a6a52]">per night</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {!isHotel ? (
              <Field label={listing.maxGroupSize ? `Travelers (max ${listing.maxGroupSize})` : "Travelers"}>
                <select
                  value={Math.min(travelers, maxTravelers)}
                  onChange={(e) => setTravelers(Number(e.target.value))}
                  className={stayInput}
                >
                  {Array.from({ length: maxTravelers }, (_, index) => index + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} traveler{n === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            {!isHotel && pickingTime ? (
              <Field label="Travel date">
                <input
                  type="date"
                  value={scheduledAt.slice(0, 10)}
                  min={defaultDate(0)}
                  onChange={(e) => setScheduledAt(`${e.target.value}T10:00`)}
                  className={stayInput}
                />
              </Field>
            ) : null}
            {isHotel ? null : (
              <Field label="Notes">
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any special request" className={stayInput} />
              </Field>
            )}
            {isHotel ? null : <p className="text-[13px] text-[#7a6a52]">Estimated {inr(estimate)} before tax.</p>}
            {formError && phase === "idle" ? <p className="text-sm text-[var(--error)]">{formError}</p> : null}
            <BookActions onNow={() => (isHotel ? startHotel("now") : startTimed("now"))} onSchedule={() => (isHotel ? startHotel("schedule") : startTimed("schedule"))} />
            <p className="text-center text-[12px] text-[#7a6a52]">Book now starts today. Schedule is for a later time.</p>
          </>
        )}
        {!isHotel && (phase === "ask" || phase === "locating") ? (
          <LocationPopup
            locating={gpsState === "detecting"}
            detected={gpsState === "detected"}
            houseNumber={houseNumber}
            stateName={stateName}
            address={address}
            error={formError}
            title={isTour ? "Where should we pick you up?" : "Where are you staying?"}
            subtitle={isTour ? "Share your pickup area for this tour." : "Use GPS, or add your stay address."}
            onClose={() => {
              setGpsState("idle");
              setPhase("idle");
            }}
            onDetect={() => void detectLocation()}
            onHouse={setHouseNumber}
            onState={setStateName}
            onAddress={(value) => {
              setGpsState("idle");
              setAddress(value);
              setCustomerLat(null);
              setCustomerLng(null);
            }}
            onContinue={() => {
              try {
                setFormError("");
                stayCheckout();
              } catch (err) {
                setFormError(err instanceof Error ? err.message : "Could not book");
              }
            }}
          />
        ) : null}
        {!isHotel && phase === "map" ? (
          <PickupMapPicker
            lat={customerLat}
            lng={customerLng}
            houseNumber={houseNumber}
            stateName={stateName}
            address={address}
            locating={customerLat == null}
            resolving={resolving}
            error={formError}
            pickup
            onBack={() => setPhase("ask")}
            onConfirm={confirmMapLocation}
            onHouse={setHouseNumber}
            onState={setStateName}
            onMoved={onMapMoved}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4">
      <PriceLine unitPrice={unitPrice} priceUnit={listing.priceUnit} />
      {!isStay && !isCab && serviceOptions.length > 0 ? (
        <Field label="Select service offered by this vendor">
          <select
            value={selectedService}
            onChange={(e) => setSelectedService(e.target.value)}
            className={inputClass}
          >
            {serviceOptions.map((service) => (
              <option key={service} value={service}>{service}</option>
            ))}
          </select>
          <p className="mt-1 text-sm font-semibold text-[var(--text-muted)]">
            Vendor price: {selectedServicePrice ? inr(selectedServicePrice) : inr(unitPrice)}
          </p>
        </Field>
      ) : null}

      {phase === "idle" || phase === "ask" || phase === "locating" ? (
        <>
          {pickingTime ? (
            <Field label="When">
              <input
                type="datetime-local"
                value={scheduledAt}
                min={soonSlot()}
                onChange={(e) => setScheduledAt(e.target.value)}
                className={inputClass}
              />
            </Field>
          ) : null}
          <BookActions onNow={() => startTimed("now")} onSchedule={() => startTimed("schedule")} />
          <p className="text-center text-[12px] text-[#7a6a52]">Book now starts today. Schedule is for a later time.</p>
        </>
      ) : null}

      {phase === "ask" || phase === "locating" ? (
        <LocationPopup
          locating={gpsState === "detecting"}
          detected={gpsState === "detected"}
          houseNumber={houseNumber}
          stateName={stateName}
          address={isCab ? pickupAddress || address : address}
          error={formError}
          title={listing.categoryId === "jobs" ? "Your location" : "Where should the vendor come?"}
          subtitle={listing.categoryId === "jobs" ? "Use GPS, or share your area and city." : "Use GPS, or add house / flat details."}
          onClose={() => {
            setGpsState("idle");
            setPhase("idle");
          }}
          onDetect={() => void detectLocation()}
          onHouse={setHouseNumber}
          onState={setStateName}
          onAddress={(value) => {
            setGpsState("idle");
            setAddress(value);
            if (isCab) setPickupAddress(value);
          }}
          onContinue={() => {
            const value = address.trim() || pickupAddress.trim();
            if (!houseNumber.trim() && !stateName.trim()) {
              setFormError("Add house / flat number or state.");
              return;
            }
            if (!value) {
              setFormError("Type the area and city too.");
              return;
            }
            setFormError("");
            if (isCab) setPickupAddress(value);
            setAddress(value);
            finishService();
          }}
        />
      ) : null}

      {phase === "map" ? (
        <PickupMapPicker
          lat={customerLat}
          lng={customerLng}
          houseNumber={houseNumber}
          stateName={stateName}
          address={isCab ? pickupAddress || address : address}
          locating={customerLat == null}
          resolving={resolving}
          error={formError}
          pickup
          onBack={() => setPhase("ask")}
          onConfirm={confirmMapLocation}
          onHouse={setHouseNumber}
          onState={setStateName}
          onMoved={onMapMoved}
        />
      ) : null}

      {phase === "choose" || phase === "schedule" ? (
        <>
          <div className="rounded-2xl bg-[var(--background-blue)] px-3 py-3">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              Service location
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                value={houseNumber}
                onChange={(e) => setHouseNumber(e.target.value)}
                placeholder="House / flat no."
                className={`${inputClass} mt-0 bg-white`}
              />
              <input
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="State"
                className={`${inputClass} mt-0 bg-white`}
              />
            </div>
            <textarea
              value={isCab ? pickupAddress : address}
              onChange={(e) => {
                const value = e.target.value;
                if (isCab) setPickupAddress(value);
                setAddress(value);
              }}
              rows={2}
              placeholder="Street, area, city"
              className={`${inputClass} mt-2 bg-white`}
            />
            <button type="button" onClick={() => void detectLocation()} className="mt-2 text-xs font-semibold text-[var(--primary)]">
              Detect again
            </button>
          </div>

          {isCab ? (
            <Field label="Drop">
              <input value={dropAddress} onChange={(e) => setDropAddress(e.target.value)} placeholder="Drop location" className={inputClass} />
            </Field>
          ) : null}

          {phase === "schedule" ? (
            <Field label="When">
              <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className={inputClass} />
            </Field>
          ) : null}

          {formError ? <p className="text-sm text-[var(--error)]">{formError}</p> : null}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => goCheckout(soonSlot())} className={primaryBtn}>
              Book now
            </button>
            {phase === "schedule" ? (
              <button type="button" onClick={() => goCheckout(scheduledAt)} className={secondaryBtn}>
                Confirm
              </button>
            ) : (
              <button type="button" onClick={() => setPhase("schedule")} className={secondaryBtn}>
                Schedule
              </button>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

function PriceLine({ unitPrice, priceUnit }: { unitPrice: number; priceUnit?: string }) {
  return (
    <p className="text-2xl font-semibold">
      {inr(unitPrice)}
      {priceUnitWord(priceUnit) ? (
        <span className="ml-2 text-sm font-medium text-[var(--text-muted)]">{priceUnitWord(priceUnit)}</span>
      ) : null}
    </p>
  );
}

const inputClass = "mt-1 w-full rounded-2xl border border-[var(--border)] px-3 py-3 text-sm";
const stayInput =
  "mt-1.5 w-full rounded-xl border-0 bg-[#f6f1e8] px-3 py-2.5 text-sm text-[#12241f] outline-none ring-1 ring-[#eadfcd] placeholder:text-[#a89880] focus:bg-white focus:ring-[#0f766e]";
const stayBtn =
  "inline-flex h-11 w-full items-center justify-center rounded-full bg-[#0f3d38] text-sm font-semibold text-white disabled:opacity-60";
const primaryBtn =
  "inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] text-sm font-semibold text-white disabled:opacity-60";
const secondaryBtn =
  "inline-flex h-12 w-full items-center justify-center rounded-full border border-slate-300 bg-white text-sm font-semibold text-slate-900";

function BookActions({ onNow, onSchedule }: { onNow: () => void; onSchedule: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={onNow} className={primaryBtn}>
        Book now
      </button>
      <button type="button" onClick={onSchedule} className={secondaryBtn}>
        Schedule
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[12px] font-medium text-[#5b6e68]">
      {label}
      {children}
    </label>
  );
}

function LocationPopup({
  locating,
  detected,
  houseNumber,
  stateName,
  address,
  error,
  title,
  subtitle,
  onClose,
  onDetect,
  onHouse,
  onState,
  onAddress,
  onContinue,
}: {
  locating: boolean;
  detected: boolean;
  houseNumber: string;
  stateName: string;
  address: string;
  error: string;
  title: string;
  subtitle: string;
  onClose: () => void;
  onDetect: () => void;
  onHouse: (value: string) => void;
  onState: (value: string) => void;
  onAddress: (value: string) => void;
  onContinue: () => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#071614]/55 md:items-center md:p-5">
      <button type="button" className="absolute inset-0" aria-label="Close" onClick={onClose} />
      <div className="relative max-h-[min(90vh,680px)] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-18px_50px_-24px_rgba(7,22,20,0.45)] md:rounded-[28px] md:px-7 md:pb-7 md:pt-6 md:shadow-[0_24px_70px_-30px_rgba(7,22,20,0.55)]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#eadfcd] md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e6f4f1] text-[#0f766e]"><MapPin className="h-4 w-4" aria-hidden /></span>
            <div>
            <h3 className="text-[18px] font-semibold tracking-tight text-[#12241f]">{title}</h3>
            <p className="mt-0.5 text-[13px] leading-5 text-[#7a6a52]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f4efe4] text-[#5b6e68]"
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </div>

        <button
          type="button"
          disabled={locating}
          onClick={onDetect}
          className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0f3d38] text-sm font-semibold text-white disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : detected ? (
            <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden />
          ) : (
            <LocateFixed className="h-4 w-4" strokeWidth={2.2} aria-hidden />
          )}
          {locating ? "Detecting…" : detected ? "Detected" : "Use exact location"}
        </button>

        <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#b3a48c]">
          <span className="h-px flex-1 bg-[#efe6d4]" />
          or enter address
          <span className="h-px flex-1 bg-[#efe6d4]" />
        </div>

        <div className="space-y-2.5 rounded-2xl border border-[#eee5d5] bg-[#fbf9f4] p-3.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#7a6a52]">House / flat</span>
              <input value={houseNumber} onChange={(e) => onHouse(e.target.value)} placeholder="12A" className={`${stayInput} mt-0 bg-white`} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#7a6a52]">State</span>
              <input value={stateName} onChange={(e) => onState(e.target.value)} placeholder="State" className={`${stayInput} mt-0 bg-white`} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[#7a6a52]">Street, area, city</span>
            <textarea
              value={address}
              onChange={(e) => onAddress(e.target.value)}
              rows={2}
              placeholder="Road, area, city"
              className={`${stayInput} mt-0 resize-none bg-white`}
            />
          </label>
        </div>
        {error ? <p className="mt-2 text-sm text-[var(--error)]">{error}</p> : null}
        <button
          type="button"
          onClick={onContinue}
          className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full bg-[#0f3d38] text-sm font-semibold text-white shadow-[0_10px_20px_-12px_rgba(15,61,56,0.8)]"
        >
          Continue with address
        </button>
      </div>
    </div>,
    document.body,
  );
}
