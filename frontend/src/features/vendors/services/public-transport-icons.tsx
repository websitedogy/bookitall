import { cn } from "@/shared/lib/cn";
import type { PublicTransportTypeId } from "./public-transport-data";

const vehicles: Record<PublicTransportTypeId, { emoji: string; bg: string }> = {
  auto: { emoji: "🛺", bg: "#FEF3C7" },
  car: { emoji: "🚘", bg: "#DBEAFE" },
  "mini-bus": { emoji: "🚐", bg: "#E0E7FF" },
  bus: { emoji: "🚌", bg: "#DCFCE7" },
  van: { emoji: "🚍", bg: "#F3E8FF" },
};

export function PublicTransportIcon({ id, className = "" }: { id: PublicTransportTypeId; className?: string }) {
  const item = vehicles[id];
  return (
    <div
      className={cn("flex h-full w-full items-center justify-center rounded-2xl", className)}
      style={{ background: item.bg }}
      aria-hidden="true"
    >
      <span className="select-none text-[42px] leading-none drop-shadow-md md:text-[58px]">
        {item.emoji}
      </span>
    </div>
  );
}
