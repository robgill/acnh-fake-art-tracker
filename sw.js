/*
 * Relative URLs so this worker works on GitHub Pages at
 * https://robgill.github.io/acnh-fake-art-tracker/
 * Bump CACHE when shipping a change to the precached files.
 */
const CACHE = "redd-art-v2";

const CORE = [
  "./index.html",
  "./css/styles.css",
  "./js/app.js",
  "./manifest.json",
  "./icons/icon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/og.png",
  "./fonts/varela-round-latin.woff2",
  "./fonts/varela-round-latin-ext.woff2",
  "./fonts/raleway-800-latin.woff2",
  "./fonts/raleway-800-latin-ext.woff2",
];

const INDEX = new URL("./index.html", self.location);

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // IGN comparison photos stay on IGN's servers and are never written to this cache.
  if (url.hostname.endsWith("ignimgs.com") || url.hostname.endsWith("ign.com")) return;
  if (url.origin !== self.location.origin) return;
  event.respondWith(fromCache(event.request));
});

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(CORE);
  const artUrl = new URL("./data/art.json", self.location);
  const artRes = await fetch(artUrl);
  if (!artRes.ok) throw new Error("art.json");
  const art = await artRes.clone().json();
  await cache.put(artUrl, artRes);
  const images = [];
  for (const item of art) {
    if (item.realImage && !/^https?:/i.test(item.realImage)) {
      images.push(new URL(item.realImage, self.location));
    }
    if (item.fakeImage && !/^https?:/i.test(item.fakeImage)) {
      images.push(new URL(item.fakeImage, self.location));
    }
  }
  await cache.addAll(images);
}

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  if (request.mode === "navigate") {
    const page = await cache.match(INDEX);
    if (page) return page;
  }
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(request, fresh.clone());
    return fresh;
  } catch (err) {
    if (request.mode === "navigate") {
      const page = await cache.match(INDEX);
      if (page) return page;
    }
    return new Response("Offline", { status: 503, statusText: "Offline" });
  }
}
