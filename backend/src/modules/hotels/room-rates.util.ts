export type ParsedRoomRate = {
  name: string;
  price: number;
  occupancy: number;
  total: number;
};

/**
 * Parses vendor roomRates strings such as:
 * "Deluxe Room: ₹2500 / 2 guests / 3 rooms; Suite: ₹4500 / 4 guests / 1 rooms"
 * Also tolerates legacy homestay variants like "2 guests guests" or "units"/"beds".
 */
export function parseRoomRates(text?: string | null): ParsedRoomRate[] {
  if (!text) return [];
  return String(text)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const colonIdx = part.indexOf(':');
      if (colonIdx === -1) return null;
      const name = part.slice(0, colonIdx).trim();
      const rest = part.slice(colonIdx + 1).trim();
      if (!name) return null;
      const bits = rest.split('/').map((item) => item.trim());
      const price = Number((bits[0] || '').replace(/[^\d.]/g, ''));
      const occupancyMatch = (bits[1] || '').match(/\d+/);
      const totalMatch = (bits[2] || '').match(/\d+/);
      const occupancyRaw = occupancyMatch ? Number(occupancyMatch[0]) : 2;
      const totalRaw = totalMatch ? Number(totalMatch[0]) : 1;
      return {
        name,
        price: Number.isFinite(price) && price > 0 ? price : 0,
        occupancy: Number.isFinite(occupancyRaw) && occupancyRaw >= 1 ? Math.floor(occupancyRaw) : 2,
        total: Number.isFinite(totalRaw) && totalRaw >= 1 ? Math.floor(totalRaw) : 1,
      };
    })
    .filter((room): room is ParsedRoomRate => Boolean(room && room.name));
}

export function parseMaxGuestsValue(raw?: unknown, fallback = 2): number {
  const match = String(raw ?? '').match(/\d+/);
  if (!match) return fallback;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : fallback;
}

export function isChildrenNotAllowed(childPolicy?: unknown): boolean {
  return /not\s*allowed|no\s*children/i.test(String(childPolicy ?? ''));
}
