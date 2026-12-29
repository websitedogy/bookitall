const CACHE = "bookitall-shell-v10";
const OFFLINE_URL = "/offline.html";
const ORDER_SOUND_URL = "/sounds/order-alert.wav";
const NOTIFICATION_ICON = "/icons/icon-192.png";
const NOTIFICATION_BADGE = "/icons/badge-96.png";

let ringToken = 0;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll([OFFLINE_URL, NOTIFICATION_ICON, NOTIFICATION_BADGE]);
      try {
        await cache.add(ORDER_SOUND_URL);
      } catch {
        // Sound cache is optional; install should still succeed.
      }
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return cached || Response.error();
    }),
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(showVendorPush(event));
});

self.addEventListener("notificationclick", (event) => {
  ringToken += 1;
  event.notification.close();
  const url = event.notification.data?.url || "/vendors/my-orders";
  event.waitUntil(openOrderScreen(url));
});

self.addEventListener("notificationclose", () => {
  ringToken += 1;
});

async function showVendorPush(event) {
  let data = {
    title: "Book It All",
    body: "Open Book It All",
    url: "/vendors/my-orders",
    tag: "bookitall",
    ring: false,
  };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // payload may be empty
  }

  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  windows.forEach((client) => client.postMessage({ type: "vendor-order", ...data }));

  // Only suppress the OS notification when the vendor is actively looking at the app.
  // Any hidden, minimized, locked, or undefined-focus tab MUST show a real OS notification
  // so Android/iOS play sound and Chrome does not fall back to a silent background message.
  if (appIsStrictlyFocused(windows)) return;

  const token = ++ringToken;
  await notifyOnce(data, data.tag || `vendor-order-${Date.now()}`);

  if (data.ring) {
    // Send follow-up high-priority OS notifications while keeping the push event alive;
    // the backend scheduler also sends high-urgency pushes every 20 seconds while pending.
    for (const delay of [8_000, 10_000]) {
      await wait(delay);
      if (token !== ringToken) return;
      if (await appIsStrictlyFocusedNow()) return;
      await notifyOnce(data, `${data.tag || "vendor-order"}-retry-${delay}`);
    }
  }
}

function appIsStrictlyFocused(windows) {
  return windows.some((client) => client.visibilityState === "visible" && client.focused === true);
}

async function appIsStrictlyFocusedNow() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return appIsStrictlyFocused(windows);
}

async function notifyOnce(data, tag) {
  const title = data.title || "New order";
  const isRing = Boolean(data.ring);
  const baseOptions = {
    body: data.body || "Open Book It All to accept the order",
    icon: NOTIFICATION_ICON,
    badge: NOTIFICATION_BADGE,
    data: { url: data.url || "/vendors/my-orders", ring: isRing },
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: isRing ? [800, 200, 800, 200, 800, 200, 1200] : [300, 120, 300],
    silent: false,
    timestamp: Date.now(),
  };
  const candidates = [
    { ...baseOptions, sound: ORDER_SOUND_URL, actions: isRing ? [{ action: "open", title: "Open order" }] : undefined },
    { ...baseOptions, actions: isRing ? [{ action: "open", title: "Open order" }] : undefined },
    baseOptions,
    { body: baseOptions.body, icon: baseOptions.icon, badge: baseOptions.badge, data: baseOptions.data, tag },
  ];
  for (const options of candidates) {
    try {
      if (!options.actions) delete options.actions;
      await self.registration.showNotification(title, options);
      return;
    } catch {
      // Try next compatible notification payload shape.
    }
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function openOrderScreen(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if ("focus" in client) {
      await client.focus();
      if ("navigate" in client) {
        try {
          await client.navigate(url);
        } catch {
          // keep the focused window
        }
      }
      return;
    }
  }
  await self.clients.openWindow(url);
}
