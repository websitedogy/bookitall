export function priceUnitWord(unit?: string | null) {
  const raw = String(unit ?? "")
    .trim()
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\/\s*/, "")
    .replace(/^per\s+/, "");
  if (!raw) return "";
  if (raw === "hour" || raw === "hourly") return "hourly";
  if (raw === "day" || raw === "daily") return "daily";
  if (raw === "night") return "night";
  if (raw === "km") return "km";
  if (raw === "person") return "person";
  if (raw === "room") return "room";
  if (raw === "visit") return "visit";
  if (raw === "service") return "service";
  return raw;
}

export function inr(value: string | number) {
  const amount = typeof value === "string" ? Number(value) : value;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function stars(value: string | number) {
  return Number(value).toFixed(1);
}

const IST_TIME_ZONE = "Asia/Kolkata";

export function toIstIso(value?: string | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T00:00:00+05:30`;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
    return `${raw.replace(" ", "T")}+05:30`;
  }
  return raw;
}

export function formatIstDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(toIstIso(value) ?? value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: IST_TIME_ZONE,
  }).format(date);
}

export function formatIstDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(toIstIso(value) ?? value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: IST_TIME_ZONE,
  }).format(date);
}

export function formatIstInput(value?: string | Date | null) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(toIstIso(value) ?? value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: IST_TIME_ZONE,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return `${pick("year")}-${pick("month")}-${pick("day")}T${hour}:${pick("minute")}`;
}
