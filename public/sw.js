/* Segundo Cerebro: recibe los avisos aunque la app esté cerrada. */

/* Para abrir la app sin conexión: guardamos la página y sus archivos estáticos. */
const SHELL = "cerebro-app-v1";
const KEEP = [SHELL, "cerebro-a-mano"]; // "cerebro-a-mano" lo maneja la app (lo fijado)

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase y demás: directo a la red
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  // La página: primero la red (para tener siempre lo último); sin conexión, la copia guardada
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(async () => (await caches.match("/", { cacheName: SHELL })) || Response.error()),
    );
    return;
  }

  // Archivos estáticos (nunca cambian de contenido para un mismo nombre): primero la copia
  if (url.pathname.startsWith("/_next/static/") || /\.(png|ico|svg|webmanifest|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(SHELL).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Segundo Cerebro", body: event.data ? event.data.text() : "" };
  }

  const jobs = [
    // iOS exige mostrar siempre una notificación por cada aviso recibido
    self.registration.showNotification(data.title || "Segundo Cerebro", {
      body: data.body || "",
      icon: "/icon-192.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    }),
  ];
  if (typeof data.badge === "number" && "setAppBadge" in self.navigator) {
    jobs.push(data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge());
  }
  event.waitUntil(Promise.all(jobs).catch(() => {}));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.postMessage({ type: "abrir", url });
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
