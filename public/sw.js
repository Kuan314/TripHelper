const CACHE = 'triphelper-v1'
const SHELL = ['./', './manifest.webmanifest', './icon.svg', './tokyo-banner.jpg']

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const html = await (await fetch('./', { cache: 'reload' })).text()
    // Vite hashes asset names, so read them out of index.html.
    const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1])
    await cache.addAll([...SHELL, ...assets])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  const save = (res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
    return res
  }
  e.respondWith(req.mode === 'navigate'
    ? fetch(req).then(save).catch(() => caches.match('./'))
    : caches.match(req).then((hit) => hit || fetch(req).then(save)))
})
