/* Pinlesson: nhận thông báo nhắc buổi dạy. Được nạp vào service worker chính (workbox importScripts). */
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Pinlesson', body: e.data ? e.data.text() : '' } }
  const base = self.registration.scope
  e.waitUntil(self.registration.showNotification(d.title || 'Pinlesson', {
    body: d.body || '',
    tag: d.tag,
    icon: base + 'icon-192.png',
    badge: base + 'icon-192.png',
    data: { hash: d.hash || '#/' },
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const hash = (e.notification.data && e.notification.data.hash) || '#/'
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const w = wins.find((c) => c.url.startsWith(self.registration.scope))
    if (w) {
      // app đang mở: báo app chuyển tới đúng buổi rồi đưa lên trước
      w.postMessage({ type: 'pinlesson-open', hash })
      return w.focus()
    }
    return self.clients.openWindow(self.registration.scope + hash)
  })())
})
