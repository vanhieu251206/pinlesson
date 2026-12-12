import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { DB } from '@/data/types'
import { applyRemote, getDB, getMeta, onLocalEdit, resetLocal, setMeta } from '@/data/store'
import { consumeOAuthRedirect, isConfigured, sb } from '@/lib/supabase'
import { decide } from '@/lib/syncLogic'
import { disablePush } from '@/lib/push'
import { track } from '@/lib/track'

/**
 * Đồng bộ toàn bộ dữ liệu lên Supabase (bảng pinlesson_db, 1 dòng/tài khoản).
 * App vẫn chạy offline: mọi thứ ghi vào máy trước, có mạng + đã đăng nhập thì đẩy lên sau 2 giây.
 */
export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error'
/** ready = đã biết có phiên đăng nhập hay chưa (tránh nháy màn đăng nhập khi mở app) */
interface State { ready: boolean; status: SyncStatus; email?: string; userId?: string; at?: string; error?: string }

/**
 * Mở app không chờ mạng: Supabase lưu phiên ở localStorage, đọc thẳng ra để vào app ngay.
 * getSession() có thể phải lên mạng làm mới token (hết hạn sau 1 tiếng) → mạng yếu là treo màn chờ vài giây.
 * Phiên thật được kiểm tra ngầm sau đó; bị đăng xuất thật (token bị thu hồi) thì sự kiện SIGNED_OUT đưa về màn đăng nhập.
 */
function storedUser(): { id: string; email?: string } | null {
  if (!isConfigured || typeof localStorage === 'undefined' || typeof location === 'undefined' || /[?&](code|error)=/.test(location.search)) return null
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      if (!/^sb-.+-auth-token$/.test(k)) continue
      const u = JSON.parse(localStorage.getItem(k) || 'null')?.user
      if (u?.id) return { id: u.id, email: u.email }
    }
  } catch { /* hỏng thì chờ getSession như cũ */ }
  return null
}
const cached = storedUser()

let state: State = cached
  ? { ready: true, status: 'syncing', userId: cached.id, email: cached.email }
  : { ready: !isConfigured, status: 'off' }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useSync = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => state)

const BACKUP = 'pinlesson.db.backup'
const hasData = (d: DB) => d.families.length > 0 || d.sessions.length > 0
let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

/** Đồng bộ 1 lần: tải bản trên mây, quyết định lấy về hay đẩy lên */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    try { await syncOnce() } finally { running = null }
    if (again) { again = false; await syncNow() }
  })()
  return running
}

async function syncOnce() {
  const uid = state.userId
  if (!isConfigured || !uid) return
  if (!navigator.onLine) return set({ status: 'offline' })
  set({ status: 'syncing', error: undefined })
  try {
    // chỉ hỏi "lần sửa cuối lúc nào" (vài chục byte); cần kéo về mới tải toàn bộ dữ liệu → đỡ tốn egress
    const { data: remote, error } = await (await sb()).from('pinlesson_db').select('updated_at').eq('user_id', uid).maybeSingle()
    if (error) throw error
    const d = decide(getMeta(), remote, uid, hasData(getDB()))
    if (d === 'pull' || d === 'pull-backup') {
      const { data: full, error: e1 } = await (await sb()).from('pinlesson_db').select('data, updated_at').eq('user_id', uid).single()
      if (e1) throw e1
      if (d === 'pull-backup') localStorage.setItem(BACKUP, JSON.stringify(getDB()))
      applyRemote(full.data as DB)
      setMeta({ dirty: false, syncedAt: full.updated_at, syncUser: uid })
    } else if (d === 'push') {
      const editedAt = getMeta().editedAt
      const { data: row, error: e2 } = await (await sb()).from('pinlesson_db')
        .upsert({ user_id: uid, data: getDB(), updated_at: new Date().toISOString() })
        .select('updated_at').single()
      if (e2) throw e2
      // trong lúc đẩy mà người dùng sửa tiếp thì vẫn còn "dirty"
      setMeta({ dirty: getMeta().editedAt !== editedAt, syncedAt: row.updated_at, syncUser: uid })
      if (getMeta().dirty) again = true
    } else setMeta({ syncUser: uid })
    set({ status: 'ok', at: new Date().toISOString() })
  } catch (e) {
    set({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message })
  }
}

function onSession(s: Session | null) {
  if (s?.user) {
    const changed = s.user.id !== state.userId || !confirmed
    confirmed = true
    set({ ready: true, email: s.user.email, userId: s.user.id, status: state.status === 'off' ? 'syncing' : state.status })
    if (changed) { syncNow(); track('login', 'ever') }
  } else set({ ready: true, status: 'off', email: undefined, userId: undefined })
}

/** Đã có phiên xác nhận từ Supabase (không chỉ đọc từ bộ nhớ máy) */
let confirmed = false
let started = false
/** Gọi 1 lần khi mở app */
export function startSync() {
  if (started || !isConfigured) return
  started = true
  consumeOAuthRedirect().then(sb).then((c) => c.auth.getSession()).then(
    // lỗi mạng khi làm mới token: giữ phiên đã lưu (app chạy offline), lần có mạng sẽ thử lại
    ({ data, error }) => { if (data.session || !error || !cached) onSession(data.session); else set({ status: 'offline' }) },
    () => { if (!cached) onSession(null) },
  )
  sb().then((c) => c.auth.onAuthStateChange((e, s) => { if (s || e === 'SIGNED_OUT') onSession(s) }))
  onLocalEdit(() => { clearTimeout(timer); timer = setTimeout(syncNow, 2000) })
  addEventListener('online', () => syncNow())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow() })
}

/* ---------------- Tài khoản ---------------- */

/** Đăng xuất: lưu nốt lên mây rồi xoá dữ liệu trên máy. Chưa lưu được thì không cho đăng xuất (tránh mất dữ liệu). */
export async function signOut() {
  await syncNow()
  if (getMeta().dirty) throw new Error('Chưa lưu kịp lên mây. Kiểm tra mạng rồi thử lại')
  // tắt nhắc trên máy này để người sau dùng máy không nhận thông báo của mình
  await disablePush().catch(() => {})
  await (await sb()).auth.signOut()
  resetLocal()
}

export const hasBackup = () => !!localStorage.getItem(BACKUP)
