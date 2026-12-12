/**
 * Cache kết quả tính toán theo từng phiên bản dữ liệu.
 *
 * Store không bao giờ sửa trực tiếp `db` đã commit (mỗi lần sửa là 1 bản sao mới), nên có thể nhớ kết quả
 * theo tham chiếu: bản `db` mới → cache mới, bản cũ bị thu gom rác cùng cache của nó (WeakMap).
 * Chỉ cache cho bản đã `freeze` (store gọi khi commit). Dữ liệu tự dựng (unit test, bản xem trước…) có thể
 * bị sửa sau khi tính nên luôn tính lại.
 *
 * Kết quả trả về từ cache dùng chung: nơi gọi KHÔNG được sửa (sort/push) trực tiếp trên đó.
 */
const frozen = new WeakSet<object>()
const caches = new WeakMap<object, Map<string, unknown>>()

export const freeze = (db: object) => { frozen.add(db) }

export function memo<T>(db: object, key: string, fn: () => T): T {
  if (!frozen.has(db)) return fn()
  let m = caches.get(db)
  if (!m) caches.set(db, (m = new Map()))
  if (m.has(key)) return m.get(key) as T
  const v = fn()
  m.set(key, v)
  return v
}

/** Khoá cache cho 1 nhà: chỉ dùng được khi `fam` đúng là object nằm trong db (không phải bản đang sửa dở) */
export function famKey(db: { families?: readonly object[] }, fam: { id: string }): string | null {
  return db.families?.includes(fam) ? fam.id : null
}

/** Gom mảng theo khoá, có cache theo mảng gốc (mảng trong db cũng bất biến) */
const groups = new WeakMap<object, Map<string, Map<string, unknown[]>>>()
export function groupBy<T>(arr: readonly T[], name: string, key: (x: T) => string): Map<string, T[]> {
  let byName = groups.get(arr)
  const hit = byName?.get(name)
  if (hit) return hit as Map<string, T[]>
  const out = new Map<string, T[]>()
  for (const x of arr) {
    const k = key(x)
    const g = out.get(k)
    if (g) g.push(x); else out.set(k, [x])
  }
  if (frozenArrays.has(arr)) {
    if (!byName) groups.set(arr, (byName = new Map()))
    byName.set(name, out as Map<string, unknown[]>)
    for (const g of out.values()) frozenArrays.add(g) // nhóm con cũng bất biến → gom tiếp được cache
  }
  return out
}

/** Mảng con của db đã commit (sessions, payments…): coi như bất biến */
const frozenArrays = new WeakSet<object>()
export function freezeDB(db: Record<string, unknown>) {
  freeze(db)
  for (const v of Object.values(db)) if (Array.isArray(v)) frozenArrays.add(v)
}
