import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { DB } from '@/data/types'
import { applyRemote, getDB, getMeta, onLocalEdit, resetLocal, setMeta } from '@/data/store'
import { consumeOAuthRedirect, isConfigured, supabase } from '@/lib/supabase'
import { decide } from '@/lib/syncLogic'
import { track } from '@/lib/track'

/**
 * Đồng bộ toàn bộ dữ liệu lên Supabase (bảng pinlesson_db, 1 dòng/tài khoản).
 * App vẫn chạy offline: mọi thứ ghi vào máy trước, có mạng + đã đăng nhập thì đẩy lên sau 2 giây.
 */
export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error'
/** ready = đã biết có phiên đăng nhập hay chưa (tránh nháy màn đăng nhập khi mở app) */
interface State { ready: boolean; status: SyncStatus; email?: string; userId?: string; at?: string; error?: string }

let state: State = { ready: !isConfigured, status: 'off' }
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
    const { data: remote, error } = await supabase.from('pinlesson_db').select('data, updated_at').eq('user_id', uid).maybeSingle()
    if (error) throw error
    const d = decide(getMeta(), remote, uid, hasData(getDB()))
    if (d === 'pull' || d === 'pull-backup') {
      if (d === 'pull-backup') localStorage.setItem(BACKUP, JSON.stringify(getDB()))
      applyRemote(remote!.data as DB)
      setMeta({ dirty: false, syncedAt: remote!.updated_at, syncUser: uid })
    } else if (d === 'push') {
      const editedAt = getMeta().editedAt
      const { data: row, error: e2 } = await supabase.from('pinlesson_db')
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
    const changed = s.user.id !== state.userId
    set({ ready: true, email: s.user.email, userId: s.user.id, status: state.status === 'off' ? 'syncing' : state.status })
    if (changed) { syncNow(); track('login', 'ever') }
  } else set({ ready: true, status: 'off', email: undefined, userId: undefined })
}

let started = false
/** Gọi 1 lần khi mở app */
export function startSync() {
  if (started || !isConfigured) return
  started = true
  consumeOAuthRedirect().then(() => supabase.auth.getSession()).then(({ data }) => onSession(data.session), () => onSession(null))
  supabase.auth.onAuthStateChange((_e, s) => onSession(s))
  onLocalEdit(() => { clearTimeout(timer); timer = setTimeout(syncNow, 2000) })
  addEventListener('online', () => syncNow())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow() })
}

/* ---------------- Tài khoản ---------------- */

const viErr = (m: string) =>
  /invalid login/i.test(m) ? 'Sai email hoặc mật khẩu'
    : /not confirmed/i.test(m) ? 'Email chưa xác nhận. Mở hộp thư, bấm link xác nhận rồi đăng nhập lại'
      : /already registered/i.test(m) ? 'Email này đã có tài khoản, hãy đăng nhập'
        : /rate limit|too many/i.test(m) ? 'Thử quá nhiều lần, đợi ít phút rồi thử lại'
          : /at least 6/i.test(m) ? 'Mật khẩu cần ít nhất 6 ký tự'
            : m

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(viErr(error.message))
}

/** Tạo tài khoản. Trả về true nếu cần xác nhận email trước khi đăng nhập. */
export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
  if (error) throw new Error(viErr(error.message))
  return !data.session
}

/** Đăng xuất: lưu nốt lên mây rồi xoá dữ liệu trên máy. Chưa lưu được thì không cho đăng xuất (tránh mất dữ liệu). */
export async function signOut() {
  await syncNow()
  if (getMeta().dirty) throw new Error('Chưa lưu kịp lên mây. Kiểm tra mạng rồi thử lại')
  await supabase.auth.signOut()
  resetLocal()
}

export const hasBackup = () => !!localStorage.getItem(BACKUP)
