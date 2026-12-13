/* MNLIA — service worker : l'application se lance hors ligne (la conversation, elle, a besoin du réseau). */
const CACHE = "mnlia-v6";
const SHELL = ["./", "./index.html", "./style.css", "./mind.js", "./tools.js", "./voice.js", "./ear.js", "./holo.js", "./app.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
/* À l'installation on va chercher des copies neuves, sans passer par le cache HTTP de GitHub Pages */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => fetch(new Request(u, { cache: "reload" })).then(r => { if (r.ok) return c.put(u, r); }).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
/* Fichiers du site : on sert le cache tout de suite et on le rafraîchit en arrière-plan. Le reste (API, polices) passe tel quel. */
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r.url, { cache: "no-cache" }).then(v => { if (v.ok) c.put(r, v.clone()); return v; }).catch(() => hit);
    return hit || net;
  }));
});

self.addEventListener("notificationclick", e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then(l => l.length ? l[0].focus() : self.clients.openWindow("./"))); });
