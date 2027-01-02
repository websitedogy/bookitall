import { api } from "@/shared/lib/api";
import { useAuth, type AuthUser, type SavedAddress, type SavedAddressLabel } from "@/features/auth/store";
import type { SavedLocation } from "@/shared/lib/geo";

export type { SavedAddress, SavedAddressLabel };

export const SAVED_ADDRESSES_KEY = "bookitall-saved-addresses";
export const SAVED_ADDRESSES_CHANGE_EVENT = "bookitall-saved-addresses-change";

export const ADDRESS_LABEL_OPTIONS: Array<{
  value: SavedAddressLabel;
  label: string;
  hint: string;
}> = [
  { value: "HOME", label: "Home", hint: "Your home address" },
  { value: "WORK", label: "Work / Office", hint: "Your workplace" },
  { value: "OTHER", label: "Other", hint: "Friend, family or another person" },
];

export type SavedAddressInput = {
  label: SavedAddressLabel;
  customLabel?: string;
  recipientName?: string;
  recipientPhone?: string;
  houseNumber?: string;
  landmark?: string;
  state?: string;
  pincode?: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  isDefault?: boolean;
};

export function addressBaseLabel(label: SavedAddressLabel) {
  if (label === "HOME") return "Home";
  if (label === "WORK") return "Work / Office";
  return "Other";
}

export function savedAddressDisplayLabel(item: Pick<SavedAddress, "label" | "customLabel">) {
  const custom = item.customLabel?.trim();
  if (custom) return custom;
  return addressBaseLabel(item.label);
}

function fold(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function savedAddressFullLine(item: Partial<SavedAddress>) {
  const parts: string[] = [];
  const seen = new Set<string>();
  const push = (value?: string | null) => {
    const clean = value?.trim();
    if (!clean) return;
    const key = fold(clean);
    if (seen.has(key)) return;
    seen.add(key);
    parts.push(clean);
  };
  push(item.houseNumber);
  if (item.landmark?.trim()) push(`Near ${item.landmark.trim().replace(/^near\s+/i, "")}`);
  for (const chunk of (item.address ?? "").split(",")) {
    push(chunk);
  }
  push(item.state);
  push(item.pincode);
  return parts.join(", ");
}

export function pinFromAddressText(value: string) {
  return value.match(/\b(\d{6})\b/)?.[1] ?? "";
}

export function toSavedLocationFromAddress(item: SavedAddress): SavedLocation {
  const full = savedAddressFullLine(item) || item.address;
  const display = savedAddressDisplayLabel(item);
  return {
    line1: item.houseNumber?.trim() || item.address.split(",")[0]?.trim() || display,
    line2: [item.state, item.pincode].filter(Boolean).join(" ") || display,
    full,
    houseNumber: item.houseNumber?.trim() || undefined,
    state: item.state?.trim() || undefined,
    lat: item.lat ?? undefined,
    lng: item.lng ?? undefined,
    source: "search",
    savedAddressId: item.id,
    savedAddressLabel: display,
    recipientName: item.recipientName?.trim() || undefined,
    recipientPhone: item.recipientPhone?.trim() || undefined,
  };
}

export function readGuestSavedAddresses(): SavedAddress[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(SAVED_ADDRESSES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SavedAddress[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item?.id && item?.address?.trim()).slice(0, 20);
  } catch {
    return [];
  }
}

export function writeGuestSavedAddresses(list: SavedAddress[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(list.slice(0, 20)));
  window.dispatchEvent(new Event(SAVED_ADDRESSES_CHANGE_EVENT));
}

export function getSavedAddressesForUser(user: AuthUser | null | undefined): SavedAddress[] {
  if (user && Array.isArray(user.savedAddresses)) {
    return user.savedAddresses;
  }
  return readGuestSavedAddresses();
}

function makeLocalId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `addr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cleanInput(input: SavedAddressInput): SavedAddressInput {
  const digits = (input.recipientPhone ?? "").replace(/\D/g, "").slice(-10);
  const pincode = (input.pincode ?? "").replace(/\D/g, "").slice(0, 6);
  return {
    label: input.label,
    customLabel: input.customLabel?.trim() || undefined,
    recipientName: input.recipientName?.trim() || undefined,
    recipientPhone: digits || undefined,
    houseNumber: input.houseNumber?.trim() || undefined,
    landmark: input.landmark?.trim() || undefined,
    state: input.state?.trim() || undefined,
    pincode: pincode || undefined,
    address: input.address.trim(),
    lat: typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : null,
    lng: typeof input.lng === "number" && Number.isFinite(input.lng) ? input.lng : null,
    isDefault: Boolean(input.isDefault),
  };
}

export async function saveUserAddress(
  input: SavedAddressInput,
  editingId?: string | null,
  token?: string | null,
): Promise<{ saved: SavedAddress; all: SavedAddress[] }> {
  const cleaned = cleanInput(input);
  if (token) {
    const path = editingId ? `/auth/me/addresses/${editingId}` : "/auth/me/addresses";
    const method = editingId ? "PATCH" : "POST";
    const res = await api<AuthUser>(path, {
      method,
      token,
      body: JSON.stringify(cleaned),
    });
    if (res.data) {
      useAuth.getState().updateUser(res.data);
      window.dispatchEvent(new Event(SAVED_ADDRESSES_CHANGE_EVENT));
      const all = Array.isArray(res.data.savedAddresses) ? res.data.savedAddresses : [];
      const saved =
        (editingId ? all.find((row) => row.id === editingId) : all.find((row) => row.address === cleaned.address && row.label === cleaned.label)) ??
        all[0];
      return { saved, all };
    }
    throw new Error("Could not save address");
  }

  const current = readGuestSavedAddresses();
  const id = editingId || makeLocalId();
  const record: SavedAddress = { ...cleaned, id };
  let next: SavedAddress[];
  if (editingId && current.some((item) => item.id === editingId)) {
    const makeDefault = Boolean(record.isDefault || current.find((item) => item.id === editingId)?.isDefault);
    next = current.map((item) =>
      item.id === editingId
        ? { ...record, isDefault: makeDefault }
        : makeDefault
          ? { ...item, isDefault: false }
          : item,
    );
  } else {
    const makeDefault = Boolean(record.isDefault || current.length === 0);
    next = makeDefault
      ? [{ ...record, isDefault: true }, ...current.map((item) => ({ ...item, isDefault: false }))]
      : [...current, { ...record, isDefault: false }];
  }
  writeGuestSavedAddresses(next);
  const saved = next.find((item) => item.id === id) ?? next[0];
  return { saved, all: next };
}

export async function removeUserAddress(id: string, token?: string | null): Promise<SavedAddress[]> {
  if (token) {
    const res = await api<AuthUser>(`/auth/me/addresses/${id}`, {
      method: "DELETE",
      token,
    });
    if (res.data) {
      useAuth.getState().updateUser(res.data);
      window.dispatchEvent(new Event(SAVED_ADDRESSES_CHANGE_EVENT));
      return Array.isArray(res.data.savedAddresses) ? res.data.savedAddresses : [];
    }
    throw new Error("Could not delete address");
  }
  const filtered = readGuestSavedAddresses().filter((item) => item.id !== id);
  if (filtered.length > 0 && !filtered.some((item) => item.isDefault)) {
    filtered[0] = { ...filtered[0], isDefault: true };
  }
  writeGuestSavedAddresses(filtered);
  return filtered;
}
