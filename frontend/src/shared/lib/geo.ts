import type { StreetAddress } from "@/shared/lib/format-address";

export const LIVE_LOCATION_KEY = "bookitall-live-location";
export const LIVE_LOCATION_CHANGE_EVENT = "bookitall-location-change";

export type SavedLocation = StreetAddress & {
  lat?: number;
  lng?: number;
  source?: "search" | "city" | "gps";
  savedAddressId?: string;
  savedAddressLabel?: string;
  recipientName?: string;
  recipientPhone?: string;
};

export function readSavedLocation(): SavedLocation | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(LIVE_LOCATION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SavedLocation | string;
    if (typeof parsed === "string") return { line1: parsed, line2: "", full: parsed, source: "city" };
    if (!parsed?.line1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSavedLocation(place: SavedLocation) {
  window.localStorage.setItem(LIVE_LOCATION_KEY, JSON.stringify(place));
  window.dispatchEvent(new Event(LIVE_LOCATION_CHANGE_EVENT));
}

export const RECENT_LOCATIONS_KEY = "bookitall-recent-locations";

function locationKey(place: SavedLocation) {
  return (place.full || place.line1).trim().toLowerCase();
}

export function readRecentLocations(): SavedLocation[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(RECENT_LOCATIONS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SavedLocation[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((place) => place?.line1).slice(0, 6);
  } catch {
    return [];
  }
}

export function rememberRecentLocation(place: SavedLocation) {
  if (typeof window === "undefined" || !place.line1) return;
  const key = locationKey(place);
  const next = [place, ...readRecentLocations().filter((item) => locationKey(item) !== key)].slice(0, 6);
  window.localStorage.setItem(RECENT_LOCATIONS_KEY, JSON.stringify(next));
}

export function getQuickPosition(timeoutMs = 5000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported"));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, (firstError) => {
      if (firstError?.code === 1) {
        reject(firstError);
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, () => reject(firstError), {
        enableHighAccuracy: true,
        timeout: Math.min(4000, timeoutMs),
        maximumAge: 30_000,
      });
    }, {
      enableHighAccuracy: false,
      timeout: timeoutMs,
      maximumAge: 60_000,
    });
  });
}

export function getExactPosition(timeoutMs = 15000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported"));
      return;
    }

    let best: GeolocationPosition | null = null;
    let settled = false;
    let settleTimer: number | null = null;

    const cleanup = () => {
      window.clearTimeout(timer);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      navigator.geolocation.clearWatch(watchId);
    };

    const finish = (value: GeolocationPosition | null, error?: GeolocationPositionError | Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (value) resolve(value);
      else reject(error ?? new Error("Could not read GPS"));
    };

    const fallbackToQuick = (error?: GeolocationPositionError | Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (best) {
        resolve(best);
        return;
      }
      if ((error as GeolocationPositionError | undefined)?.code === 1) {
        reject(error);
        return;
      }
      getQuickPosition(Math.min(8000, timeoutMs)).then(resolve, () =>
        reject(error ?? new Error("Could not read GPS")),
      );
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        if (pos.coords.accuracy <= 20) {
          finish(pos);
          return;
        }
        // Return the best available fix quickly instead of waiting the full timeout indoors.
        if (settleTimer === null) {
          settleTimer = window.setTimeout(() => {
            if (best) finish(best);
          }, Math.min(3500, timeoutMs));
        }
      },
      (error) => fallbackToQuick(error),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 10_000 },
    );

    const timer = window.setTimeout(() => fallbackToQuick(), timeoutMs);
  });
}

export async function reverseGeocodeAddress(lat: number, lon: number): Promise<StreetAddress> {
  const url = new URL("/api/location/reverse", window.location.origin);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  const response = await fetch(url);
  if (!response.ok) throw new Error("geocode failed");
  const data = (await response.json()) as StreetAddress;
  if (!data.line1) throw new Error("empty address");
  return data;
}

export async function locateExactPlace(lat: number, lng: number): Promise<StreetAddress> {
  const place = await reverseGeocodeAddress(lat, lng);
  if (!place?.line1) throw new Error("empty address");
  return place;
}
