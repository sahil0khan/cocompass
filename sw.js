const CACHE_NAME = "cocompass-static-v4-role-workspaces-suitability-20261204";
const PRECACHE = ["/", "/index.html", "/styles.css", "/app.js", "/assistant.js", "/data/facilities.min.json", "/data/dev/facilities.dev.json", "/src/features/facility-picker/FacilityPicker.js", "/src/features/facility-picker/config.js", "/src/features/facility-picker/conditions.js", "/src/features/facility-picker/i18n.js", "/src/features/facility-picker/loadFacilities.js", "/src/features/facility-picker/ranking.js", "/src/features/facility-picker/services.js", "/src/features/facility-picker/types.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
