/* MNLIA — service worker : l'application se lance hors ligne (la conversation, elle, a besoin du réseau). */
const CACHE = "mnlia-v2";
const SHELL = ["./", "./index.html", "./style.css", "./mind.js", "./holo.js", "./app.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
/* Fichiers du site : on sert le cache tout de suite et on le rafraîchit en arrière-plan. Le reste (API, polices) passe tel quel. */
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(v => { if (v.ok) c.put(r, v.clone()); return v; }).catch(() => hit);
    return hit || net;
  }));
});
