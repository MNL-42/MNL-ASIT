/* MNLIA — service worker : l'application se lance hors ligne (la conversation, elle, a besoin du réseau). */
const CACHE = "mnlia-v9";
const SHELL = ["./", "./index.html", "./style.css", "./mind.js", "./tools.js", "./voice.js", "./ear.js", "./holo.js", "./panels.js", "./faces.js", "./app.js", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];
/* À l'installation on va chercher des copies neuves, sans passer par le cache HTTP de GitHub Pages */
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => fetch(new Request(u, { cache: "reload" })).then(r => { if (r.ok) return c.put(u, r); }).catch(() => {})))).then(() => self.skipWaiting())));
/* Le moteur de visages (8 Mo, vendor/) a sa propre mémoire, qui survit aux mises à jour de l'appli */
const VENDOR = "mnlia-vendor-1";
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith("mnlia-vendor")).map(k => caches.delete(k)))).then(() => self.clients.claim())));
/* Fichiers du site : d'abord la version la plus récente sur internet (donc les nouveautés s'affichent tout de suite),
   et la copie gardée en mémoire seulement hors ligne ou si le réseau met plus de 5 secondes à répondre. */
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  /* vendor/ : fichiers qui ne changent jamais → d'abord la copie gardée, sinon téléchargement sans limite de temps (gros fichiers, réseau lent) */
  if (u.pathname.includes("/vendor/")) {
    e.respondWith((async () => {
      const c = await caches.open(VENDOR), hit = await c.match(r);
      if (hit) return hit;
      const v = await fetch(r);
      if (v.ok) c.put(r, v.clone());
      return v;
    })());
    return;
  }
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
