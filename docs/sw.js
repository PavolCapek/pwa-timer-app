const cacheName = 'pwa-timer-app-v2'
const shell = ['./', './manifest.webmanifest', './180.png', './192.png', './512.png',
  './style.css', './app.js', './timer.js', './audio.js', './storage.js']

self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  await cache.addAll(shell.map(path => new Request(path, { cache: 'reload' })))
  // Replace the single-file counter immediately. Future timer updates can wait
  // until the user finishes their workout and closes the app.
  if (await caches.has('pwa-timer-app-v1')) await self.skipWaiting()
})())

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
