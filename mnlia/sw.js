/* MNLIA — service worker : l'application se lance hors ligne (la conversation, elle, a besoin du réseau). */
const CACHE = "mnlia-v8";
const SHELL = ["./", "./index.html", "./style.css", "./mind.js", "./tools.js", "./voice.js", "./ear.js", "./holo.js", "./panels.js", "./app.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
/* À l'installation on va chercher des copies neuves, sans passer par le cache HTTP de GitHub Pages */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => fetch(new Request(u, { cache: "reload" })).then(r => { if (r.ok) return c.put(u, r); }).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
/* Fichiers du site : d'abord la version la plus récente sur internet (donc les nouveautés s'affichent tout de suite),
   et la copie gardée en mémoire seulement hors ligne ou si le réseau met plus de 5 secondes à répondre. */
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000);
    try {
      let v = await fetch(r.url, { cache: "no-cache", signal: ctl.signal });
      clearTimeout(timer);
      /* une page qui a été redirigée ne peut pas être renvoyée telle quelle à la navigation */
      if (v.redirected) v = new Response(await v.blob(), { status: v.status, statusText: v.statusText, headers: v.headers });
      if (v.ok) c.put(r, v.clone());
      return v;
    } catch {
      clearTimeout(timer);
      return (await c.match(r, { ignoreSearch: true })) || Response.error();
    }
  })());
});

self.addEventListener("notificationclick", e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then(l => l.length ? l[0].focus() : self.clients.openWindow("./"))); });
