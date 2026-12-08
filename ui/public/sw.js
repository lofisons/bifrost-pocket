// Keeps Bifrost Pocket working with no network: everything the app is made of is
// kept on the device the first time it is opened, and refreshed in the
// background whenever the network is there. What a first visit may not have
// fetched yet (the instrument's module with the piano, the workers, the
// demos) is fetched as the worker is installed. The loop shelf is in the
// page's own script, so it is kept with it.
const CACHE = "pocket-v3";
const FIRST = ["./", "index.html", "manifest.webmanifest", "pocket.wasm", "worklet.js", "render-worker.js", "theme.js", "demos/shadow-walk.lf", "demos/fog.lf", "demos/signal.lf"];

self.addEventListener("install", (e) => {
  // each one on its own: one that is missing does not keep the others out
  e.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FIRST.map((u) => cache.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const kept = await cache.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => kept);
      // what is kept answers at once; the network refreshes it for next time
      return kept ?? fresh;
    }),
  );
});
