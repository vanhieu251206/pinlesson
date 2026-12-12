import { useSyncExternalStore } from 'react'
import type { DB } from '@/data/types'
import { addDays, today } from '@/lib/date'
import { HORIZON_DAYS, missingSessions } from '@/lib/schedule'
import { pruneOld, retentionCutoff } from '@/lib/retention'
import { freezeDB } from '@/lib/memo'

/**
 * Kho dữ liệu cục bộ (localStorage). Toàn bộ app đọc/ghi qua đây,
 * sau này thay bằng Supabase chỉ cần đổi file này.
 */
const KEY = 'pinlesson.db'

export const DEFAULT_POLICY = { noticeHours: 12, lateChargePct: 50, makeupOnNotice: true }

export function emptyDB(): DB {
  return {
    version: 1, families: [], students: [], slots: [], sessions: [], payments: [], charges: [],
    settings: { tutorName: '', bankBin: '', bankAcc: '', bankHolder: '', radiusM: 150, defaultPolicy: { ...DEFAULT_POLICY } },
  }
}

export const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))

const hasLS = typeof localStorage !== 'undefined'

function load(): DB {
  if (!hasLS) return emptyDB() // unit test (node)
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...emptyDB(), ...JSON.parse(raw) }
  } catch { /* dữ liệu hỏng → bắt đầu trống */ }
  return emptyDB()
}

let db: DB = load()
freezeDB(db as unknown as Record<string, unknown>)
const subs = new Set<() => void>()

/* ---- Thông tin đồng bộ: dirty = có sửa tay chưa đẩy lên mây ---- */
const META = 'pinlesson.meta'
export interface Meta { dirty: boolean; editedAt?: string; syncedAt?: string; syncUser?: string }
let meta: Meta = (() => { try { return JSON.parse((hasLS && localStorage.getItem(META)) || '') as Meta } catch { return { dirty: false } } })()
export const getMeta = () => meta
export function setMeta(p: Partial<Meta>) { meta = { ...meta, ...p }; if (hasLS) localStorage.setItem(META, JSON.stringify(meta)) }
const editSubs = new Set<() => void>()
/** Gọi fn mỗi khi người dùng sửa dữ liệu (không tính phần app tự sinh buổi / tự dọn) */
export const onLocalEdit = (fn: () => void) => { editSubs.add(fn); return () => { editSubs.delete(fn) } }

/** auto = thay đổi app tự làm (sinh buổi theo lịch, dọn dữ liệu cũ, áp bản từ mây): không đánh dấu cần đẩy lên */
function commit(next: DB, auto = false) {
  db = next
  freezeDB(db as unknown as Record<string, unknown>)
  schedulePersist()
  if (!auto) { setMeta({ dirty: true, editedAt: new Date().toISOString() }); editSubs.forEach((f) => f()) }
  subs.forEach((f) => f())
}

/*
 * Ghi xuống máy SAU khi màn hình đã vẽ xong (JSON.stringify + localStorage chạy đồng bộ, ghi ngay trong lúc
 * bấm sẽ làm chậm phản hồi). Nhiều lần sửa trong cùng 1 khung hình gộp thành 1 lần ghi.
 * Khoảng hở chưa ghi chỉ ~1 khung hình; app bị ẩn / đóng thì ghi ngay.
 */
let persistTimer = false
let persisted: DB | null = db
export function flushPersist() {
  persistTimer = false
  if (!hasLS || persisted === db) return
  persisted = db
  try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* hết chỗ: giữ trong bộ nhớ, lần sau thử lại */ persisted = null }
}
function schedulePersist() {
  if (!hasLS || persistTimer) return
  persistTimer = true
  // rAF chạy trước khi vẽ → setTimeout 0 trong đó chạy ngay sau khi vẽ. Tab ẩn (không có rAF) thì ghi luôn.
  if (typeof requestAnimationFrame === 'function' && document.visibilityState === 'visible') requestAnimationFrame(() => setTimeout(flushPersist, 0))
  else setTimeout(flushPersist, 0)
}
if (typeof window !== 'undefined') {
  addEventListener('pagehide', flushPersist)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPersist() })
}

/** Đăng xuất: xoá dữ liệu trên máy (đã có bản trên mây) để người khác dùng máy không thấy */
export function resetLocal() {
  meta = { dirty: false }
  if (hasLS) { localStorage.removeItem(META); localStorage.removeItem('pinlesson.db.backup') }
  commit(emptyDB(), true)
  flushPersist()
}

/** Áp dữ liệu tải từ mây về (không tính là sửa tay) */
export function applyRemote(next: DB) {
  commit({ ...emptyDB(), ...next }, true)
  ensureSessions()
}

export const getDB = () => db
export function useDB(): DB {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, getDB)
}

/** Sửa dữ liệu: nhận bản nháp (bản sao), ghi lại sau khi fn chạy xong */
export function update(fn: (draft: DB) => void, auto = false) {
  const draft = structuredClone(db)
  fn(draft)
  commit(draft, auto)
}
export const replaceDB = (next: DB) => commit({ ...emptyDB(), ...next })

/** Sinh các buổi theo lịch cố định cho tới HORIZON_DAYS ngày tới (gọi khi mở app) */
export function ensureSessions(from?: string, to?: string) {
  const t = today()
  if (!from && !to) pruneOldData()
  // lùi 31 ngày để bù các buổi trong quá khứ (vd vừa tạo lịch từ đầu tháng)
  const add = missingSessions(db, from ?? addDays(t, -31), to ?? addDays(t, HORIZON_DAYS), newId)
  if (add.length) update((d) => { d.sessions.push(...add) }, true)
}

/** Tự xoá buổi học và khoản trả cũ hơn 6 tháng (số dư nợ được giữ lại) */
export function pruneOldData(t = today()) {
  const next = pruneOld(db, retentionCutoff(t))
  if (next) commit(next, true)
}

// đồng bộ giữa các tab
if (typeof window !== 'undefined') addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  db = persisted = load()
  freezeDB(db as unknown as Record<string, unknown>)
  subs.forEach((f) => f())
})

/** Hoàn tác: chụp trạng thái trước khi sửa (db bất biến nên giữ tham chiếu là đủ) */
export const snapshot = () => db
export const restore = (snap: DB) => commit(snap)
