import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Đồng bộ với Supabase (giả lập): mỗi lần đồng bộ chỉ hỏi updated_at,
 * chỉ khi cần kéo về mới tải cột data (đỡ tốn egress).
 */
const h = vi.hoisted(() => {
  const ls = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v),
    removeItem: (k: string) => void ls.delete(k), clear: () => ls.clear(), key: () => null, length: 0,
  } as Storage
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
  ;(globalThis as { addEventListener?: unknown }).addEventListener = () => {}
  ;(globalThis as { document?: unknown }).document = { addEventListener: () => {}, visibilityState: 'visible' }
  return {
    remote: null as null | { data: unknown; updated_at: string },
    selects: [] as string[],
    upserts: 0,
  }
})

vi.mock('@/lib/push', () => ({ disablePush: async () => {} }))
vi.mock('@/lib/track', () => ({ track: () => {} }))
vi.mock('@/lib/supabase', () => {
  const row = (cols: string) => (h.remote ? Object.fromEntries(cols.split(',').map((c) => c.trim()).map((c) => [c, (h.remote as Record<string, unknown>)[c]])) : null)
  const from = () => ({
    select: (cols: string) => {
      h.selects.push(cols)
      const q = { eq: () => q, maybeSingle: async () => ({ data: row(cols), error: null }), single: async () => ({ data: row(cols), error: h.remote ? null : new Error('no row') }) }
      return q
    },
    upsert: (r: { data: unknown; updated_at: string }) => {
      h.upserts++
      h.remote = { data: r.data, updated_at: r.updated_at }
      return { select: () => ({ single: async () => ({ data: { updated_at: r.updated_at }, error: null }) }) }
    },
  })
  const client = {
    from,
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.c' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  }
  return {
    isConfigured: true,
    consumeOAuthRedirect: async () => {},
    sb: async () => client,
  }
})

const { startSync, syncNow } = await import('@/data/sync')
const store = await import('@/data/store')

const fam = (name: string) => ({ id: name, name, billing: 'per_session', monthlyFee: 0, policy: { noticeHours: 12, lateChargePct: 0, makeupOnNotice: true }, createdAt: '2026-12-01' })

describe('đồng bộ', () => {
  beforeEach(() => { h.selects = [] })

  it('lần đầu: trên mây chưa có gì → đẩy lên, không tải data', async () => {
    store.update((d) => { d.families.push(fam('Nhà A') as never) })
    startSync()
    await vi.waitFor(() => expect(h.upserts).toBe(1))
    await syncNow()
    expect(h.selects.every((c) => c === 'updated_at')).toBe(true)
  })

  it('không có gì mới → chỉ hỏi updated_at', async () => {
    h.selects = []
    await syncNow()
    expect(h.selects).toEqual(['updated_at'])
  })

  it('máy khác vừa sửa → tải data về và áp dụng', async () => {
    h.selects = []
    h.remote = { data: { ...store.getDB(), families: [fam('Nhà A'), fam('Nhà B')] }, updated_at: '2099-01-01T00:00:00Z' }
    await syncNow()
    expect(h.selects).toEqual(['updated_at', 'data, updated_at'])
    expect(store.getDB().families.map((f) => f.name)).toEqual(['Nhà A', 'Nhà B'])
    expect(store.getMeta().syncedAt).toBe('2099-01-01T00:00:00Z')
  })

  it('sửa trên máy này → đẩy lên, không tải data', async () => {
    h.selects = []
    const before = h.upserts
    store.update((d) => { d.families.push(fam('Nhà C') as never) })
    await syncNow()
    expect(h.upserts).toBe(before + 1)
    expect(h.selects).toEqual(['updated_at'])
    expect((h.remote!.data as { families: unknown[] }).families).toHaveLength(3)
  })
})
