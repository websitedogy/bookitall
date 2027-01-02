"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LocateFixed, MapPin, Plus } from "lucide-react";
import type { StreetAddress } from "@/shared/lib/format-address";
import { navbarPinLabel } from "@/shared/lib/format-address";
import {
  getExactPosition,
  getQuickPosition,
  LIVE_LOCATION_CHANGE_EVENT,
  locateExactPlace,
  readRecentLocations,
  readSavedLocation,
  rememberRecentLocation,
  writeSavedLocation,
  type SavedLocation,
} from "@/shared/lib/geo";
import {
  savedAddressDisplayLabel,
  savedAddressFullLine,
  toSavedLocationFromAddress,
} from "@/shared/lib/saved-addresses";
import { AddressFormModal } from "@/features/addresses/address-form-modal";
import { AddressLabelIcon } from "@/features/addresses/address-label-icon";
import { useSavedAddresses } from "@/features/addresses/use-saved-addresses";

const POPULAR_PLACES: Array<StreetAddress & { lat: number; lng: number }> = [
  { line1: "Hyderabad", line2: "Telangana", full: "Hyderabad, Telangana", lat: 17.385, lng: 78.4867 },
  { line1: "Khammam", line2: "Telangana", full: "Khammam, Telangana", lat: 17.2473, lng: 80.1514 },
  { line1: "Bengaluru", line2: "Karnataka", full: "Bengaluru, Karnataka", lat: 12.9716, lng: 77.5946 },
  { line1: "Goa", line2: "", full: "Goa", lat: 15.2993, lng: 74.124 },
  { line1: "Chennai", line2: "Tamil Nadu", full: "Chennai, Tamil Nadu", lat: 13.0827, lng: 80.2707 },
  { line1: "Mumbai", line2: "Maharashtra", full: "Mumbai, Maharashtra", lat: 19.076, lng: 72.8777 },
  { line1: "Vijayawada", line2: "Andhra Pradesh", full: "Vijayawada, Andhra Pradesh", lat: 16.5062, lng: 80.648 },
  { line1: "Delhi", line2: "Delhi", full: "Delhi", lat: 28.6139, lng: 77.209 },
  { line1: "Pune", line2: "Maharashtra", full: "Pune, Maharashtra", lat: 18.5204, lng: 73.8567 },
];

function pickPopular(recent: StreetAddress[], min = 5) {
  const recentKeys = new Set(recent.map(placeKey));
  const unused = POPULAR_PLACES.filter((place) => !recentKeys.has(placeKey(place)));
  const extra = POPULAR_PLACES.filter((place) => recentKeys.has(placeKey(place)));
  return [...unused, ...extra].slice(0, Math.max(min, unused.length));
}

type SearchHit = StreetAddress & { lat: number; lng: number };

function placeKey(place: StreetAddress) {
  return (place.full || place.line1).trim().toLowerCase();
}

export function LiveLocation({
  homePage = false,
  mobileCompact = false,
}: {
  homePage?: boolean;
  mobileCompact?: boolean;
}) {
  const [place, setPlace] = useState<SavedLocation | null>(null);
  const savedAddresses = useSavedAddresses();
  const [recent, setRecent] = useState<SavedLocation[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locationError, setLocationError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = readSavedLocation();
    if (saved) setPlace(saved);
    setRecent(readRecentLocations());
    if (!saved) void detect();
    const syncSaved = () => {
      const latest = readSavedLocation();
      if (latest) setPlace(latest);
      setRecent(readRecentLocations());
    };
    window.addEventListener(LIVE_LOCATION_CHANGE_EVENT, syncSaved);
    return () => window.removeEventListener(LIVE_LOCATION_CHANGE_EVENT, syncSaved);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits([]);
      return;
    }
    const positionPanel = () => {
      if (
        window.matchMedia("(max-width: 767px)").matches &&
        rootRef.current &&
        panelRef.current
      ) {
        panelRef.current.style.setProperty(
          "--location-panel-top",
          `${Math.round(rootRef.current.getBoundingClientRect().bottom + 8)}px`,
        );
      } else {
        panelRef.current?.style.removeProperty("--location-panel-top");
      }
    };
    positionPanel();
    window.addEventListener("resize", positionPanel);
    window.setTimeout(() => inputRef.current?.focus(), 0);
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", positionPanel);
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/location/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as SearchHit[];
        setHits(Array.isArray(data) ? data : []);
      } catch {
        setHits([]);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  function remember(next: SavedLocation, addRecent = true) {
    setPlace(next);
    writeSavedLocation(next);
    if (addRecent) {
      rememberRecentLocation(next);
      setRecent(readRecentLocations());
    }
  }

  async function detect(addRecent = false) {
    if (!navigator.geolocation) {
      setLocationError("Location is not supported by this browser.");
      return;
    }
    if (!window.isSecureContext) {
      setLocationError("Location requires a secure HTTPS connection.");
      return;
    }
    setBusy(true);
    setLocationError("");
    try {
      const position = await getExactPosition(12000).catch(() => getQuickPosition(6000));
      const data = await locateExactPlace(position.coords.latitude, position.coords.longitude);
      remember(
        {
          ...data,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          source: "gps",
        },
        addRecent,
      );
    } catch (error) {
      const code = (error as { code?: number })?.code;
      setLocationError(
        code === 1
          ? "Allow location permission in your browser settings."
          : code === 2
            ? "Your location is unavailable. Please try again."
            : "Location timed out. Please enable GPS and try again."
      );
    } finally {
      setBusy(false);
    }
  }

  const label = busy
    ? "Detecting…"
    : place
      ? place.savedAddressLabel
        ? `${place.savedAddressLabel} · ${navbarPinLabel(place)}`
        : navbarPinLabel(place)
      : "Your location";
  const currentHint = busy ? "Finding your area…" : locationError || place?.full || place?.line1 || "Detect your area";
  const searching = query.trim().length >= 2;
  const popular = pickPopular(recent);

  return (
    <div
      ref={rootRef}
      className={`font-location relative ml-auto ${
        mobileCompact ? "w-[min(40vw,13rem)]" : "w-[min(50vw,13rem)]"
      } shrink-0 md:ml-0 md:w-[15.75rem]`}
    >
      <label
        className={`flex h-10 w-full items-center gap-2 rounded-full border bg-white px-3 shadow-[0_2px_8px_rgba(15,23,42,0.06)] md:h-9 md:gap-2 md:px-3 ${
          homePage ? "border-orange-200" : "border-[#1e3a5f]/25"
        }`}
      >
        <MapPin
          className={`h-3.5 w-3.5 shrink-0 md:h-4 md:w-4 ${homePage ? "text-[#f97316]" : "text-[#2b7cff]"}`}
          aria-hidden
        />
        <input
          ref={inputRef}
          value={open ? query : label}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (!open) setQuery("");
            setOpen(true);
          }}
          placeholder="Search area, city, street"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label="Search location"
          suppressHydrationWarning
          className={`min-w-0 flex-1 bg-transparent text-[13px] font-medium outline-none placeholder:font-normal md:text-[13px] ${
            homePage
              ? "text-[#102b4c] placeholder:text-slate-400"
              : "text-[#2563eb] placeholder:text-[#93c5fd]"
          }`}
        />
        <button
          type="button"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#64748b] transition hover:bg-slate-50 md:h-6 md:w-6"
          aria-label={open ? "Close location options" : "Open location options"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOpen((value) => !value)}
          suppressHydrationWarning
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </label>

      {open ? (
        <div
          ref={panelRef}
          role="listbox"
          aria-label="Choose location"
          className="fixed left-3 right-3 top-[var(--location-panel-top,0px)] z-[60] max-h-[min(28rem,60dvh)] overflow-y-auto rounded-2xl border border-[#e5e7eb] bg-white py-1 shadow-[0_16px_40px_-18px_rgba(21,32,43,0.38)] md:absolute md:left-auto md:right-0 md:top-full md:mt-1.5 md:max-h-[22rem] md:w-[20.5rem]"
        >
          <button
            type="button"
            className="flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-[#f8fafc]"
            onClick={() => {
              setOpen(false);
              void detect(true);
            }}
          >
            <LocateFixed className="mt-0.5 h-4 w-4 shrink-0 text-[#2563eb]" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[#2563eb]">{busy ? "Detecting GPS…" : "Use current location"}</span>
              <span className="mt-0.5 block truncate text-[12px] leading-snug text-[#60a5fa]">{currentHint}</span>
            </span>
          </button>

          <button
            type="button"
            className="flex w-full items-center gap-3 border-t border-[#eef2f6] px-3.5 py-2.5 text-left text-sm font-semibold text-[#0f766e] hover:bg-[#f0fdfa]"
            onClick={() => {
              setOpen(false);
              setAddModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">Add address (Home / Work / Other)</span>
          </button>

          {searching ? (
            <>
              <div className="mx-3 border-t border-[#eef2f6]" />
              <p className="px-3.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9ca3af]">
                Search results
              </p>
              {hits.map((hit) => (
                <button
                  key={`${hit.full}-${hit.lat}`}
                  type="button"
                  role="option"
                  className="flex w-full items-start gap-3 px-3.5 py-2.5 text-left hover:bg-[#f8fafc]"
                  onClick={() => {
                    remember({ ...hit, source: "search" });
                    setOpen(false);
                  }}
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#9ca3af]" aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-[#111827]">{navbarPinLabel(hit)}</span>
                    {hit.line2 || hit.full !== navbarPinLabel(hit) ? (
                      <span className="mt-0.5 block truncate text-[12px] text-[#9ca3af]">{hit.line2 || hit.full}</span>
                    ) : null}
                  </span>
                </button>
              ))}
              {hits.length === 0 ? (
                <p className="px-3.5 py-2.5 text-xs text-[#9ca3af]">No match. Try an area, city, or street.</p>
              ) : null}
            </>
          ) : (
            <>
              {savedAddresses.length > 0 ? (
                <>
                  <div className="mx-3 border-t border-[#eef2f6]" />
                  <p className="px-3.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9ca3af]">
                    Saved addresses
                  </p>
                  {savedAddresses.map((item) => {
                    const active = place?.savedAddressId === item.id;
                    const display = savedAddressDisplayLabel(item);
                    const full = savedAddressFullLine(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className="flex w-full items-start gap-3 px-3.5 py-2.5 text-left hover:bg-[#f8fafc]"
                        onClick={() => {
                          remember(toSavedLocationFromAddress(item));
                          setOpen(false);
                        }}
                      >
                        <AddressLabelIcon
                          label={item.label}
                          className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-[#0f766e]" : "text-[#64748b]"}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#111827]">{display}</span>
                            {item.recipientName ? (
                              <span className="truncate text-[11px] font-medium text-[#0f766e]">
                                · {item.recipientName}
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block truncate text-[12px] text-[#6b7280]">{full}</span>
                        </span>
                      </button>
                    );
                  })}
                </>
              ) : null}

              {recent.length > 0 ? (
                <>
                  <div className="mx-3 border-t border-[#eef2f6]" />
                  <p className="px-3.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9ca3af]">
                    Recent locations
                  </p>
                  {recent.map((item) => (
                    <button
                      key={placeKey(item)}
                      type="button"
                      role="option"
                      aria-selected={place ? placeKey(place) === placeKey(item) : false}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-[#f8fafc]"
                      onClick={() => {
                        remember(item);
                        setOpen(false);
                      }}
                    >
                      <MapPin className="h-4 w-4 shrink-0 text-[#9ca3af]" aria-hidden />
                      <span className="min-w-0 truncate text-sm text-[#111827]">{navbarPinLabel(item)}</span>
                    </button>
                  ))}
                </>
              ) : null}

              {popular.length > 0 ? (
                <>
                  <div className="mx-3 border-t border-[#eef2f6]" />
                  <p className="px-3.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9ca3af]">
                    Popular locations
                  </p>
                  {popular.map((cityPlace) => {
                    const active = place ? placeKey(place) === placeKey(cityPlace) : false;
                    return (
                      <button
                        key={cityPlace.full}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-[#f8fafc]"
                        onClick={() => {
                          remember({ ...cityPlace, source: "city" });
                          setOpen(false);
                        }}
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-[#9ca3af]" aria-hidden />
                        <span className="min-w-0 truncate text-sm text-[#111827]">{cityPlace.line1}</span>
                      </button>
                    );
                  })}
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {addModalOpen ? (
        <AddressFormModal
          onClose={() => setAddModalOpen(false)}
          onSaved={(saved) => {
            setAddModalOpen(false);
            remember(toSavedLocationFromAddress(saved));
          }}
        />
      ) : null}
    </div>
  );
}
