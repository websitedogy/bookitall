"use client";

import { Briefcase, Home, MapPin } from "lucide-react";
import type { SavedAddressLabel } from "@/shared/lib/saved-addresses";

export function AddressLabelIcon({
  label,
  className = "h-4 w-4",
}: {
  label: SavedAddressLabel;
  className?: string;
}) {
  if (label === "HOME") return <Home className={className} aria-hidden />;
  if (label === "WORK") return <Briefcase className={className} aria-hidden />;
  return <MapPin className={className} aria-hidden />;
}
