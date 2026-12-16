// The Pages build prepends the version and the SHA-256 digest of every file.
const cacheName = 'pwa-timer-app-' + release.version

async function download(path, expected) {
  const url = new URL(path, self.registration.scope)
  url.searchParams.set('release', release.version)
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw Error('Download failed for ' + path)
  const hash = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  if (hex !== expected) throw Error('Version mismatch for ' + path)
  return [path, response]
}

self.oninstall = event => event.waitUntil((async () => {
  const files = await Promise.all(Object.entries(release.hashes).map(([path, hash]) => download(path, hash)))
  const cache = await caches.open(cacheName)
  await Promise.all(files.map(([path, response]) => cache.put(path, response)))
  // The old counter and first timer have no Update button. Their open pages
  // keep running unchanged and load the new cached release on next navigation.
  if (await caches.has('pwa-timer-app-v1') || await caches.has('pwa-timer-app-v2')) {
    await self.skipWaiting()
  }
})())

self.onmessage = event => {
  if (event.data === 'version') event.ports[0]?.postMessage(release.version)
  if (event.data === 'activate') event.waitUntil(self.skipWaiting())
}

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
