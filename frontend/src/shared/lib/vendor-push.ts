import { api } from "@/shared/lib/api";

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isStandaloneApp() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function urlBase64ToUint8Array(base64: string) {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`;
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function keysMatch(existing: ArrayBuffer | null, expected: Uint8Array) {
  if (!existing) return false;
  const current = new Uint8Array(existing);
  if (current.length !== expected.length) return false;
  for (let i = 0; i < current.length; i += 1) {
    if (current[i] !== expected[i]) return false;
  }
  return true;
}

export async function subscribeVendorPush(token: string) {
  if (!pushSupported()) return false;
  const keyRes = await api<{ publicKey: string }>("/notifications/push/key", { token });
  const publicKey = keyRes.data?.publicKey;
  if (!publicKey) return false;
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  // Ensure our service worker is registered even if called directly.
  if (!(await navigator.serviceWorker.getRegistration("/"))) {
    await navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }
  const registration = await navigator.serviceWorker.ready;
  void registration.update().catch(() => undefined);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !keysMatch(subscription.options?.applicationServerKey ?? null, applicationServerKey)) {
    // VAPID key rotated or changed — drop the stale subscription and re-subscribe cleanly.
    await subscription.unsubscribe().catch(() => undefined);
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    });
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
  await api("/notifications/push/subscribe", {
    method: "POST",
    token,
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    }),
  });
  return true;
}

export async function enableVendorPush(token: string) {
  if (!pushSupported()) return false;
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return false;
  return subscribeVendorPush(token);
}
