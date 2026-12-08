/** Khoảng cách 2 toạ độ (mét), công thức haversine */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000
  const r = Math.PI / 180
  const dLat = (lat2 - lat1) * r
  const dLng = (lng2 - lng1) * r
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

/** Nơi gần nhất trong bán kính (có toạ độ) */
export function nearest<T extends { lat?: number; lng?: number }>(items: T[], lat: number, lng: number, radiusM: number) {
  let best: { item: T; d: number } | null = null
  for (const it of items) {
    if (it.lat == null || it.lng == null) continue
    const d = distanceM(lat, lng, it.lat, it.lng)
    if (d <= radiusM && (!best || d < best.d)) best = { item: it, d }
  }
  return best
}

export function getPosition(timeout = 10000): Promise<GeolocationPosition> {
  return new Promise((ok, fail) => {
    if (!('geolocation' in navigator)) return fail(new Error('Máy không hỗ trợ định vị'))
    navigator.geolocation.getCurrentPosition(ok, (e) => fail(new Error(
      e.code === 1 ? 'Bạn chưa cho phép quyền vị trí' : 'Không lấy được vị trí, thử lại ở chỗ thoáng hơn')),
    { enableHighAccuracy: true, timeout, maximumAge: 60000 })
  })
}

/** Mọi nơi trong bán kính, gần nhất trước */
export function within<T extends { lat?: number; lng?: number }>(items: T[], lat: number, lng: number, radiusM: number) {
  return items
    .filter((it) => it.lat != null && it.lng != null)
    .map((item) => ({ item, d: distanceM(lat, lng, item.lat!, item.lng!) }))
    .filter((x) => x.d <= radiusM)
    .sort((a, b) => a.d - b.d)
}
