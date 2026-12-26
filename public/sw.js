// Tout est mis en réserve à l'installation : l'application démarre ensuite sans connexion.
const CACHE = 'civil-notes-v2'
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
))
// Réseau d'abord pour recevoir les mises à jour ; la réserve prend le relais hors connexion.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return
  // La page est toujours revérifiée auprès du serveur, pour ne pas rester sur une ancienne version.
  const request = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request)
  e.respondWith(
    request.then((r) => {
      const copy = r.clone()
      if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, copy))
      return r
    }).catch(() => caches.match(e.request, { ignoreSearch: true })),
  )
})
