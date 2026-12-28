"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { useAuth, isPanelRole } from "@/features/auth/store";
import { api } from "@/shared/lib/api";
import { enableVendorPush, isStandaloneApp, pushSupported, subscribeVendorPush } from "@/shared/lib/vendor-push";
import { playOrderChime, unlockOrderChime } from "@/shared/lib/order-chime";

function isVendor(role?: string) {
  return role === "PARTNER" || role === "DRIVER" || role === "TECHNICIAN";
}

function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function VendorOrderPush() {
  const pathname = usePathname();
  const token = useAuth((s) => s.accessToken);
  const user = useAuth((s) => s.user);
  const vendor = isVendor(user?.role);
  const registering =
    pathname.startsWith("/vendors/services") || pathname.startsWith("/add-service");
  const [listed, setListed] = useState(false);
  const [mode, setMode] = useState<"off" | "need" | "denied" | "install">("off");
  const [busy, setBusy] = useState(false);

  const needsListingCheck = user?.role === "PARTNER";
  const onOrdersPage =
    pathname.startsWith("/vendors/my-orders") || pathname.startsWith("/partner/bookings");
  const eligible = vendor && (!needsListingCheck || listed || onOrdersPage);

  useEffect(() => {
    if (!token || !vendor || !needsListingCheck) {
      setListed(false);
      return;
    }
    let cancelled = false;
    void api<{ id: string }[]>("/vendor-listings/mine", { token })
      .then((res) => {
        if (!cancelled) setListed((res.data ?? []).length > 0);
      })
      .catch(() => {
        if (!cancelled) setListed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, vendor, needsListingCheck, pathname]);

  // Always keep granted push subscriptions synced for any vendor role (including
  // DRIVER / TECHNICIAN or partners before listings finish loading).
  useEffect(() => {
    if (!token || !vendor || isPanelRole(user?.role)) return;
    if (!pushSupported() || Notification.permission !== "granted") return;
    void subscribeVendorPush(token).catch(() => undefined);
  }, [token, vendor, user?.role]);

  useEffect(() => {
    if (!token || !vendor || !eligible || isPanelRole(user?.role)) {
      setMode("off");
      return;
    }
    if (!pushSupported()) {
      setMode(isIos() && !isStandaloneApp() ? "install" : "off");
      return;
    }
    if (Notification.permission === "granted") {
      void subscribeVendorPush(token)
        .then((ok) => setMode(ok ? "off" : "need"))
        .catch(() => setMode("need"));
      return;
    }
    if (Notification.permission === "denied") {
      setMode("denied");
      return;
    }
    setMode(isIos() && !isStandaloneApp() ? "install" : "need");
  }, [token, user, vendor, eligible]);

  if (
    mode === "off" ||
    !vendor ||
    !eligible ||
    registering ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/admin")
  ) {
    return null;
  }

  async function turnOn() {
    if (!token) return;
    unlockOrderChime();
    setBusy(true);
    try {
      const ok = await enableVendorPush(token);
      if (ok) playOrderChime(true);
      setMode(ok ? "off" : Notification.permission === "denied" ? "denied" : "need");
    } catch {
      setMode("need");
    } finally {
      setBusy(false);
    }
  }

  const copy =
    mode === "install"
      ? "On iPhone, add Book It All to the Home Screen, open that app, then tap Turn on. New orders will ring even after you leave the app or lock the phone."
      : mode === "denied"
        ? "Alerts are blocked. Allow notifications for Book It All in phone settings and turn off Battery Optimization so new orders ring when the screen is off."
        : "Tap Turn on and keep phone notification volume up so new orders ring even when the screen is off.";

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950 md:px-8">
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <Bell className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
        <p className="min-w-0 flex-1 text-[12px] leading-snug md:text-[13px]">{copy}</p>
        {mode === "need" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void turnOn()}
            className="shrink-0 rounded-full bg-[var(--primary)] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60"
          >
            {busy ? "Turning on…" : "Turn on"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
