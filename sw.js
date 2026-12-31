// Offline support: network first (asks the server for a new version), cache as fallback.
// Raise CACHE on every release (browsers cache ES modules hard). Content audio is cached on first play.
const CACHE = 'roundtrip-v7';
const SHELL = ["./", "index.html", "app.css", "manifest.webmanifest", "icon-192.png", "content/index.json", "content/grammatik.json", "content/extras.json", "content/auch.json", "content/test.json", "content/audio/index.json", "content/etappen/01.json", "content/etappen/02.json", "content/etappen/03.json", "content/etappen/04.json", "content/etappen/05.json", "content/etappen/06.json", "content/etappen/07.json", "content/etappen/08.json", "content/etappen/09.json", "content/etappen/10.json", "content/etappen/11.json", "content/etappen/12.json", "js/audio.js", "eule/eule.webp", "eule/eule-zu.webp", "eule/eule-froh.webp", "eule/eule-jubel.webp", "js/cards.js", "js/content.js", "js/erinnerung.js", "eule/mittelfinger.jpg", "eule/mittelfinger-klein.jpg", "eule/badge.png", "js/eule.js", "js/grammatik.js", "js/gespraeche.js", "js/home.js", "js/lektionen.js", "js/main.js", "js/recall.js", "js/recorder.js", "js/reise.js", "js/scheduler.js", "js/sprechen.js", "js/start.js", "js/statistik.js", "js/store.js", "js/sync.js", "js/test.js", "js/ui.js", "js/weg.js", "js/werkstatt.js"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('roundtrip-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return;
  if (!new URL(e.request.url).pathname.includes('/roundtrip/') && location.hostname !== 'localhost') return; // never touch the other apps on the same origin
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Daily reminder (js/erinnerung.js, sent by the Supabase function roundtrip-reminder): { title, body }
const remind = (d) => self.registration.showNotification(d.title || 'Vokabeln!', {
  body: d.body || 'Die Eule hat heute noch nichts von dir gehört.', tag: 'roundtrip-erinnerung', renotify: true, lang: 'de',
  image: 'eule/mittelfinger.jpg', icon: 'eule/mittelfinger-klein.jpg', badge: 'eule/badge.png',
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data?.json() ?? {}; } catch { /* default text */ }
  e.waitUntil(remind(d));
});
self.addEventListener('message', (e) => {
  if (e.data?.type === 'probe') e.waitUntil(remind({ title: 'Vokabeln!', body: 'So sieht deine Erinnerung aus. Wenn du geübt hast, bleibt die Eule still.' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow('./');
  }));
});
