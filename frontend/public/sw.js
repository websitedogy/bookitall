const CACHE = "bookitall-shell-v7";
const OFFLINE_URL = "/offline.html";
const ORDER_SOUND_URL = "/sounds/order-alert.wav";

let ringToken = 0;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]);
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
    // One clean follow-up wake inside this push event; the backend scheduler
    // sends additional high-urgency pushes while the booking stays pending.
    await wait(10_000);
    if (token !== ringToken) return;
    if (await appIsStrictlyFocusedNow()) return;
    await notifyOnce(data, `${data.tag || "vendor-order"}-retry`);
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
  const options = {
    body: data.body || "Open Book It All to accept the order",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/vendors/my-orders", ring: Boolean(data.ring) },
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: [500, 150, 500, 150, 500, 150, 900],
    sound: ORDER_SOUND_URL,
    silent: false,
    timestamp: Date.now(),
  };
  try {
    await self.registration.showNotification(title, options);
  } catch {
    delete options.sound;
    try {
      await self.registration.showNotification(title, options);
    } catch {
      delete options.renotify;
      await self.registration.showNotification(title, options);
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
