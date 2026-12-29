"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, RefreshCw } from "lucide-react";
import { api } from "@/shared/lib/api";
import { useAuth } from "@/features/auth/store";
import { enableVendorPush, pushSupported, subscribeVendorPush } from "@/shared/lib/vendor-push";
import { unlockOrderChime } from "@/shared/lib/order-chime";

export function VendorAlertControls() {
  const token = useAuth((s) => s.accessToken);
  const [status, setStatus] = useState<{ ready: boolean; count: number } | null>(null);
  const [permission, setPermission] = useState<string>("default");
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  async function refreshStatus() {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    }
    if (!token) return;
    try {
      const res = await api<{ ready: boolean; count: number }>("/notifications/push/status", { token });
      setStatus(res.data ?? null);
    } catch {
      setStatus(null);
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, [token]);

  async function syncAlerts(): Promise<boolean> {
    if (!token) return false;
    unlockOrderChime();
    setBusy(true);
    setMessage("");
    try {
      if (!pushSupported()) {
        setMessage("Push alerts require HTTPS and a supported mobile browser (on iPhone, add to Home Screen first).");
        return false;
      }
      const ok = await enableVendorPush(token);
      await refreshStatus();
      if (ok) {
        setMessage("Alerts synced! Tap Test lock-screen alert to verify sound with screen off.");
      } else if (Notification.permission === "denied") {
        setMessage("Notifications are blocked in phone settings. Enable them for Book It All and retry.");
      } else {
        setMessage("Could not enable alerts. Please allow notifications when prompted.");
      }
      return ok;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not sync alerts.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function testLockScreenAlert() {
    if (!token || countdown != null) return;
    unlockOrderChime();
    setMessage("");
    if (pushSupported() && Notification.permission !== "granted") {
      const enabled = await syncAlerts();
      if (!enabled) return;
    } else if (pushSupported()) {
      await subscribeVendorPush(token).catch(() => undefined);
    }
    setCountdown(5);
    for (let left = 5; left > 0; left -= 1) {
      setCountdown(left);
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
    setCountdown(null);
    setBusy(true);
    try {
      const res = await api<{ sent: number; total: number }>("/notifications/push/test", {
        method: "POST",
        token,
      });
      const sent = res.data?.sent ?? 0;
      const total = res.data?.total ?? 0;
      if (total === 0) {
        setMessage("No device subscribed yet. Tap Enable alerts first.");
      } else if (sent === 0) {
        setMessage("Push failed to deliver. Re-tap Enable alerts and retry.");
      } else {
        setMessage(`Test alert sent to ${sent} device${sent === 1 ? "" : "s"}.`);
      }
      await refreshStatus();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not send test alert.");
    } finally {
      setBusy(false);
    }
  }

  const active = permission === "granted" && (status?.count ?? 0) > 0;

  return (
    <div className="mx-3 mb-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 md:mx-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          {active ? (
            <Bell className="h-4 w-4 text-emerald-600" aria-hidden />
          ) : (
            <BellOff className="h-4 w-4 text-amber-600" aria-hidden />
          )}
          <span>
            {permission === "denied"
              ? "Order alerts blocked"
              : active
                ? `Order alerts active (${status?.count} device${status?.count === 1 ? "" : "s"})`
                : "Order alerts not enabled on this phone"}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || countdown != null}
            onClick={() => void syncAlerts()}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className="h-3 w-3" aria-hidden />
            {active ? "Re-sync" : "Enable alerts"}
          </button>
          <button
            type="button"
            disabled={busy || countdown != null}
            onClick={() => void testLockScreenAlert()}
            className="inline-flex h-8 items-center rounded-full bg-[var(--primary)] px-3 text-[11px] font-semibold text-white disabled:opacity-60"
          >
            {countdown != null ? `Lock screen now (${countdown}s)…` : "Test lock-screen alert"}
          </button>
        </div>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
        Tap <strong>Test lock-screen alert</strong> and lock your phone within 5 seconds. Keep phone notification volume on and Battery Optimization disabled.
      </p>
      {message ? <p className="mt-1.5 text-[11px] font-medium text-emerald-800">{message}</p> : null}
    </div>
  );
}
