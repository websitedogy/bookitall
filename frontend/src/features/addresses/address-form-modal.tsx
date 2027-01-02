"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Loader2, LocateFixed, MapPin, Search, UserRound, X } from "lucide-react";
import { useAuth } from "@/features/auth/store";
import { ApiError } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";
import type { StreetAddress } from "@/shared/lib/format-address";
import { getExactPosition, getQuickPosition, locateExactPlace } from "@/shared/lib/geo";
import {
  ADDRESS_LABEL_OPTIONS,
  pinFromAddressText,
  saveUserAddress,
  type SavedAddress,
  type SavedAddressLabel,
} from "@/shared/lib/saved-addresses";
import { AddressLabelIcon } from "./address-label-icon";

type SearchHit = StreetAddress & { lat: number; lng: number };

export function AddressFormModal({
  initial,
  defaultLabel = "HOME",
  title,
  onClose,
  onSaved,
}: {
  initial?: SavedAddress | null;
  defaultLabel?: SavedAddressLabel;
  title?: string;
  onClose: () => void;
  onSaved: (address: SavedAddress) => void;
}) {
  const token = useAuth((s) => s.accessToken);
  const [label, setLabel] = useState<SavedAddressLabel>(initial?.label ?? defaultLabel);
  const [customLabel, setCustomLabel] = useState(initial?.customLabel ?? "");
  const [forOther, setForOther] = useState(
    Boolean(initial?.recipientName?.trim() || initial?.recipientPhone?.trim() || defaultLabel === "OTHER"),
  );
  const [recipientName, setRecipientName] = useState(initial?.recipientName ?? "");
  const [recipientPhone, setRecipientPhone] = useState(initial?.recipientPhone ?? "");
  const [houseNumber, setHouseNumber] = useState(initial?.houseNumber ?? "");
  const [landmark, setLandmark] = useState(initial?.landmark ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [stateName, setStateName] = useState(initial?.state ?? "");
  const [pincode, setPincode] = useState(initial?.pincode ?? "");
  const [lat, setLat] = useState<number | null>(initial?.lat ?? null);
  const [lng, setLng] = useState<number | null>(initial?.lng ?? null);
  const [isDefault, setIsDefault] = useState(Boolean(initial?.isDefault));

  const [searchQuery, setSearchQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/location/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as SearchHit[];
        setHits(Array.isArray(data) ? data : []);
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  async function detectGps() {
    setError("");
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError("Location requires HTTPS, or search/enter address below.");
      return;
    }
    setLocating(true);
    try {
      const pos = await getExactPosition(12000).catch((err) => {
        if ((err as { code?: number })?.code === 1) throw err;
        return getQuickPosition(6000);
      });
      const place = await locateExactPlace(pos.coords.latitude, pos.coords.longitude);
      const full = place.full || [place.line1, place.line2].filter(Boolean).join(", ");
      setAddress(full);
      if (place.houseNumber?.trim()) setHouseNumber(place.houseNumber.trim());
      if (place.state?.trim()) setStateName(place.state.trim());
      const pin = pinFromAddressText(full);
      if (pin) setPincode(pin);
      setLat(pos.coords.latitude);
      setLng(pos.coords.longitude);
    } catch (err) {
      const code = (err as { code?: number })?.code;
      setError(
        code === 1
          ? "Allow location permission in your browser settings, or enter the address manually."
          : "Could not detect current location. Please search or enter the address manually.",
      );
    } finally {
      setLocating(false);
    }
  }

  function applySearchHit(hit: SearchHit) {
    const full = hit.full || [hit.line1, hit.line2].filter(Boolean).join(", ");
    setAddress(full);
    if (hit.houseNumber?.trim() && !houseNumber.trim()) setHouseNumber(hit.houseNumber.trim());
    if (hit.state?.trim()) setStateName(hit.state.trim());
    const pin = pinFromAddressText(full);
    if (pin && !pincode.trim()) setPincode(pin);
    setLat(hit.lat);
    setLng(hit.lng);
    setSearchQuery("");
    setHits([]);
    setError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const cleanAddress = address.trim();
    if (cleanAddress.length < 3) {
      setError("Enter the street, area, and city.");
      return;
    }
    const cleanPhone = recipientPhone.replace(/\D/g, "").slice(-10);
    if (forOther && cleanPhone && !/^\d{10}$/.test(cleanPhone)) {
      setError("Enter a valid 10-digit mobile number for this person.");
      return;
    }
    const cleanPin = pincode.replace(/\D/g, "").slice(0, 6);
    if (cleanPin && cleanPin.length !== 6) {
      setError("Enter a valid 6-digit pincode.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await saveUserAddress(
        {
          label,
          customLabel: label === "OTHER" ? customLabel.trim() : customLabel.trim() || undefined,
          recipientName: forOther ? recipientName.trim() : undefined,
          recipientPhone: forOther ? cleanPhone : undefined,
          houseNumber: houseNumber.trim(),
          landmark: landmark.trim(),
          state: stateName.trim(),
          pincode: cleanPin,
          address: cleanAddress,
          lat,
          lng,
          isDefault,
        },
        initial?.id ?? null,
        token,
      );
      onSaved(result.saved);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not save address");
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-[#071614]/55 md:items-center md:p-5">
      <button type="button" className="absolute inset-0" aria-label="Close" onClick={onClose} />
      <div className="relative max-h-[min(92vh,760px)] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-18px_50px_-24px_rgba(7,22,20,0.45)] md:rounded-[28px] md:px-6 md:pb-6 md:pt-5 md:shadow-[0_24px_70px_-30px_rgba(7,22,20,0.55)]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-slate-900">
              {title || (initial ? "Edit saved address" : "Add new address")}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Save Home, Work / Office, or another person&apos;s location for faster booking.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </div>

        <form onSubmit={(event) => void onSubmit(event)} className="mt-4 space-y-3.5">
          {/* Save as label */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Save address as</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {ADDRESS_LABEL_OPTIONS.map((opt) => {
                const active = label === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setLabel(opt.value);
                      if (opt.value === "OTHER") setForOther(true);
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold ring-1 transition",
                      active
                        ? "bg-[#0f3d38] text-white ring-[#0f3d38]"
                        : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
                    )}
                  >
                    <AddressLabelIcon label={opt.value} className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {label === "OTHER" ? (
              <input
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label name (e.g. Mom's House, Friend Ravi)"
                maxLength={60}
                className="mt-2 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-[#0f766e] focus:bg-white"
              />
            ) : null}
          </div>

          {/* Current location & Search */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <button
              type="button"
              disabled={locating}
              onClick={() => void detectGps()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-xs font-semibold text-white disabled:opacity-60"
            >
              {locating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LocateFixed className="h-4 w-4" aria-hidden />}
              {locating ? "Detecting current location…" : "Use current GPS location"}
            </button>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search area, street, or another city…"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#0f766e]"
              />
              {searching ? (
                <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" aria-hidden />
              ) : null}
              {hits.length > 0 ? (
                <ul className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  {hits.map((hit) => (
                    <li key={`${hit.full}-${hit.lat}-${hit.lng}`}>
                      <button
                        type="button"
                        onClick={() => applySearchHit(hit)}
                        className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-slate-900">{hit.line1}</span>
                          <span className="block truncate text-[11px] text-slate-500">{hit.full || hit.line2}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          {/* Address fields */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600">House / flat / floor</span>
              <input
                value={houseNumber}
                onChange={(e) => setHouseNumber(e.target.value)}
                placeholder="e.g. Flat 204, 12-4"
                maxLength={80}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600">Landmark (optional)</span>
              <input
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near temple, school"
                maxLength={120}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-slate-600">Street, area, city *</span>
            <textarea
              value={address}
              onChange={(e) => {
                const value = e.target.value;
                setAddress(value);
                if (!pincode.trim()) {
                  const pin = pinFromAddressText(value);
                  if (pin) setPincode(pin);
                }
              }}
              rows={2}
              required
              placeholder="Road, colony, area, city"
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#0f766e]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600">State</span>
              <input
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="e.g. Telangana"
                maxLength={80}
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600">Pincode</span>
              <input
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="500001"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
              />
            </label>
          </div>

          {/* Another person contact */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={forOther}
                onChange={(e) => setForOther(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0f3d38]"
              />
              <UserRound className="h-3.5 w-3.5 text-[#0f766e]" aria-hidden />
              Booking for another person? (Save contact details)
            </label>
            {forOther ? (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Person name"
                  maxLength={100}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
                />
                <input
                  inputMode="numeric"
                  maxLength={10}
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="10-digit mobile"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f766e]"
                />
              </div>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0f3d38]"
            />
            Set as default address
          </label>

          {error ? <p className="text-sm text-rose-600">{error}</p> : null}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 flex-[1.4] items-center justify-center rounded-full bg-[#0f3d38] text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Saving…" : initial ? "Update address" : "Save address"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
