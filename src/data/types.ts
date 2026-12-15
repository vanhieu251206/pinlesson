/** Ngày dạng 'YYYY-MM-DD', giờ dạng 'HH:mm' (giờ địa phương). Tiền: VND số nguyên. */

/** per_session: tính theo buổi, thu cuối kỳ · package: đóng trước N buổi · monthly: trọn tháng */
/** advance = thu trước đầu tháng theo lịch, tháng sau trừ buổi nghỉ */
export type BillingMode = 'advance' | 'per_session' | 'package' | 'monthly'

/** Chính sách nghỉ của từng nhà */
export interface CancelPolicy {
  /** Báo trước ít nhất bấy nhiêu giờ thì coi là "báo trước" */
  noticeHours: number
  /** Báo muộn / nghỉ đột xuất: thu bao nhiêu % học phí buổi (0, 50, 100) */
  lateChargePct: number
  /** Phụ huynh báo trước thì có được dạy bù không */
  makeupOnNotice: boolean
}

export interface Family {
  id: string
  name: string // "Minh & Na" (tự ghép) hoặc tên gọi riêng "Nhà chị Lan"
  /** true: tên tự ghép từ tên các bé, tự cập nhật khi thêm/bớt bé */
  autoName?: boolean
  parentName?: string
  phone?: string
  address?: string
  lat?: number
  lng?: number
  billing: BillingMode
  monthlyFee: number // chỉ dùng khi billing = 'monthly'
  /** Gói trả trước: số buổi mỗi lần đóng (8, 12…) */
  packageSize?: number
  /** Ngày chốt tiền trong tháng (1–28). Bỏ trống = cuối tháng */
  billDay?: number
  policy: CancelPolicy
  note?: string
  createdAt: string
  archived?: boolean
  /** Số dư dồn lại từ dữ liệu cũ đã tự xoá (>0 còn nợ, <0 trả trước) */
  carry?: number
  /** Số buổi nợ dạy bù dồn lại từ dữ liệu cũ đã xoá */
  makeupCarry?: number
}

export type StudentStatus = 'active' | 'paused' | 'stopped'

export interface Student {
  id: string
  familyId: string
  name: string
  grade?: string // "Lớp 7"
  subject?: string // "Toán"
  book?: string // "Kết nối tri thức"
  fee: number // học phí/buổi mặc định
  status: StudentStatus
}

export interface SlotMember { studentId: string; fee: number }

/** Lịch cố định hằng tuần. weekday: 0 = CN, 1 = T2 … 6 = T7 */
export interface Slot {
  id: string
  familyId: string
  weekday: number
  start: string // 'HH:mm'
  minutes: number
  members: SlotMember[]
  /** Môn của khung này (1 bé học nhiều môn: mỗi môn 1 khung). Bỏ trống = không ghi */
  subject?: string
  from: string // hiệu lực từ ngày
  until?: string // hết hiệu lực (không gồm ngày này)
}

export type SessionKind = 'regular' | 'makeup' | 'extra' | 'trial'
export type SessionStatus = 'planned' | 'done' | 'cancelled'
/** Ai/vì sao huỷ */
export type CancelReason = 'parent_notice' | 'parent_late' | 'tutor' | 'holiday'

export interface Attendee {
  studentId: string
  present: boolean
  fee: number // giá chốt tại buổi (khi có mặt)
  /** Phí tính khi vắng (nghỉ đột xuất). Mặc định 0 */
  absentFee?: number
  taught?: string
  homework?: string
  note?: string
  /** Bài tập về nhà của buổi trước: làm đủ / làm một phần / chưa làm */
  hwDone?: 'done' | 'partial' | 'none'
  /** Nhận xét nhanh: "Tiến bộ", "Mất tập trung"… */
  tags?: string[]
}

export interface Session {
  id: string
  familyId: string
  slotId?: string
  /** Ngày gốc theo lịch cố định (giữ nguyên khi dời buổi, để không sinh trùng) */
  slotDate?: string
  date: string
  start: string
  minutes: number
  kind: SessionKind
  /** Môn (chép từ khung lịch) */
  subject?: string
  status: SessionStatus
  attendees: Attendee[]
  cancelReason?: CancelReason
  /** Phí huỷ cả buổi (nghỉ đột xuất) */
  cancelFee?: number
  /** Buổi này có tạo 1 buổi nợ dạy bù không */
  owesMakeup?: boolean
  online?: boolean
  checkIn?: { at: string; lat?: number; lng?: number; method: 'geo' | 'tap' | 'manual' }
  note?: string
}

export type PayMethod = 'bank' | 'cash'
export interface Payment {
  id: string
  familyId: string
  amount: number
  date: string
  method: PayMethod
  note?: string
}

/** Khoản phát sinh ngoài học phí: in đề cương, mua đồ hộ… (cộng vào phiếu, không tính là thu nhập dạy) */
export interface Charge {
  id: string
  familyId: string
  amount: number
  date: string
  label: string
}

export interface Settings {
  tutorName: string
  bankBin: string
  bankAcc: string
  bankHolder: string
  radiusM: number
  defaultPolicy: CancelPolicy
}

export interface DB {
  version: 1
  families: Family[]
  students: Student[]
  slots: Slot[]
  sessions: Session[]
  payments: Payment[]
  charges: Charge[]
  settings: Settings
}
