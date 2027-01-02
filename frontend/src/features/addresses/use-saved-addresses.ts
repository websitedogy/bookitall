"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/store";
import {
  getSavedAddressesForUser,
  SAVED_ADDRESSES_CHANGE_EVENT,
  type SavedAddress,
} from "@/shared/lib/saved-addresses";

export function useSavedAddresses(): SavedAddress[] {
  const user = useAuth((s) => s.user);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);

  useEffect(() => {
    const sync = () => {
      setAddresses(getSavedAddressesForUser(useAuth.getState().user));
    };
    sync();
    window.addEventListener(SAVED_ADDRESSES_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SAVED_ADDRESSES_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [user]);

  return addresses;
}
