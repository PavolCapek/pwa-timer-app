const cacheName = 'pwa-timer-app-v1'
self.oninstall = event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll([
    './', './manifest.webmanifest', './180.png', './192.png', './512.png'
  ]))
)
self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('pwa-timer-app-') && key !== cacheName) await caches.delete(key)
  }
  await self.clients.claim()
})())
self.onfetch = event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return await cache.match(event.request.mode === 'navigate' ? './' : event.request) || fetch(event.request)
  })())
}
