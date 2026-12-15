import { expect, test, type Page } from '@playwright/test'

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const HEAD: Record<string, string | RegExp> = { 'Hôm nay': /Chào buổi/, 'Lịch': 'Lịch dạy', 'Học sinh': 'Học sinh', 'Học phí': 'Học phí' }
/** Bấm tab rồi chờ trang mới hiện hẳn (router chuyển trang trong transition) */
const isoToday = () => new Date().toLocaleDateString('en-CA')
/** Form Thêm học sinh: tên + học phí/buổi (1 bé) */
async function student(page: Page, name: string, fee: string, mom?: string) {
  if (mom) await page.getByLabel('Xưng hô').fill(mom)
  await page.getByLabel('Tên học sinh').fill(name)
  await page.getByLabel('Học phí mỗi buổi').fill(fee)
}
/** Lịch ngay trong form: học hôm nay (thứ của hôm nay), bắt đầu từ hôm nay */
async function todayPlan(page: Page) {
  await page.getByTestId('plan').getByRole('button', { name: WD[new Date().getDay()], exact: true }).click()
  await page.getByRole('group', { name: 'Bắt đầu dạy từ' }).getByRole('button', { name: 'Hôm nay' }).click()
}
const tab = (page: Page, name: string) => ({
  click: async () => {
    await page.getByRole('navigation').getByRole('button', { name }).click()
    await expect(page.getByRole('heading', { level: 1, name: HEAD[name] })).toBeVisible()
  },
})

test('nhà 2 bé học chung: 1 bé nghỉ đột xuất → phiếu học phí đúng → thu đủ', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()

  await page.getByLabel('Xưng hô').fill('chị Lan')
  await page.getByLabel('Tên học sinh').fill('Minh')
  await page.getByRole('button', { name: /Em\/anh học cùng/ }).click()
  await page.getByLabel('Học phí/buổi của Minh').fill('180k')
  await page.getByLabel('Tên bé 2').fill('Na')
  await page.getByLabel('Học phí/buổi của Na').fill('150k')
  await page.getByText('Tuỳ chọn khác', { exact: true }).click()
  await page.getByRole('button', { name: /Thu cuối kỳ/ }).click()
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()

  // tên tự ghép từ tên các bé
  await expect(page.getByRole('heading', { name: 'Minh & Na' })).toBeVisible()
  await page.getByRole('button', { name: '+ Đặt lịch dạy hằng tuần' }).click()
  await page.getByRole('button', { name: WD[new Date().getDay()], exact: true }).click()
  await page.getByLabel('Bắt đầu dạy từ').fill(isoToday())
  await page.getByRole('button', { name: /^Minh/ }).click()
  await page.getByRole('button', { name: /^Na/ }).click()
  await page.getByLabel('Giá/buổi của Na trong khung này').fill('100k')
  await page.getByRole('button', { name: 'Lưu lịch' }).click()
  await expect(page.getByText('Minh 180.000đ + Na 100.000đ · 1h30')).toBeVisible()
  await expect(page.getByText('Học chung', { exact: true })).toBeVisible()

  // Hôm nay có buổi → mở, Na vắng đột xuất (50% của 100k)
  await tab(page, 'Hôm nay').click()
  await page.getByTestId('session-row').filter({ hasText: 'Minh' }).first().click()
  await page.getByRole('button', { name: 'Vắng' }).nth(1).click()
  await page.getByRole('switch', { name: /Nghỉ đột xuất, vẫn tính phí/ }).click()
  await page.getByRole('button', { name: /Đã dạy xong · 230.000đ/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã ghi buổi · 230.000đ' })).toBeVisible()

  // Phiếu học phí
  await tab(page, 'Học phí').click()
  await page.getByRole('button', { name: /Minh & Na/ }).click()
  await expect(page.getByTestId('statement')).toContainText('Minh · Na nghỉ đột xuất')
  await expect(page.getByTestId('closing')).toHaveText('230.000đ')
  await expect(page.getByTestId('invoice-text')).toContainText('Cần thanh toán: 230.000đ')

  // Trả thiếu 200k → còn 30k; trả nốt → đủ
  await page.getByRole('button', { name: 'Ghi nhận phụ huynh đã trả' }).click()
  await page.getByLabel('Số tiền nhận').fill('200k')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByTestId('closing')).toHaveText('30.000đ')
  await page.getByRole('button', { name: 'Ghi nhận phụ huynh đã trả' }).click()
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByText('Đã thanh toán đủ').first()).toBeVisible()
})

test('thu trước đầu tháng (mặc định): phiếu hiện học phí dự kiến cả tháng theo lịch', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await student(page, 'Bin', '150k', 'chị Hoa')
  await expect(page.getByText(/Đầu tháng thu đủ các buổi theo lịch/)).toBeVisible()
  await todayPlan(page)
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await expect(page.getByText(new RegExp(`^${['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][new Date().getDay()]} · 18:00`))).toBeVisible()
  await page.getByRole('button', { name: /Phiếu học phí/ }).click()
  await expect(page.getByTestId('statement')).toContainText('dự kiến')
  await expect(page.getByTestId('statement')).toContainText('Học phí dự kiến tháng này')
  await expect(page.getByTestId('invoice-text')).toContainText('Học phí dự kiến tháng này')
})

test('dữ liệu mẫu: nghỉ báo trước → nợ dạy bù → xếp buổi bù', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await expect(page.getByText('Chờ xác nhận')).toBeVisible()

  await tab(page, 'Học sinh').click()
  await page.getByRole('button', { name: /Nhà chị Lan/ }).click()
  await expect(page.getByText('Còn nợ 1 buổi dạy bù')).toBeVisible()

  await page.getByRole('button', { name: 'Xếp buổi bù' }).click()
  await page.getByRole('button', { name: 'Thêm buổi', exact: true }).click()
  // buổi bù vừa tạo mở ra → chốt đã dạy
  await page.getByRole('button', { name: /Đã dạy xong/ }).click()
  await expect(page.getByText(/Còn nợ .* buổi dạy bù/)).toHaveCount(0)
})

test('nghỉ đột xuất cả buổi: áp chính sách 100% của nhà anh Tuấn', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await tab(page, 'Lịch').click()
  await page.getByRole('tab', { name: 'Danh sách' }).click()
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  await page.getByTestId('session-row').filter({ hasText: 'Nhà anh Tuấn' }).first().click()
  await page.getByRole('button', { name: 'Nghỉ buổi này' }).click()
  await page.getByRole('button', { name: 'Nghỉ đột xuất / báo muộn' }).click()
  await expect(page.getByLabel('Phí tính cho buổi nghỉ')).toHaveValue('200.000')
  await page.getByRole('button', { name: 'Phụ huynh báo trước' }).click()
  await expect(page.getByLabel('Phí tính cho buổi nghỉ')).toHaveValue('')
  await page.getByRole('button', { name: 'Xác nhận nghỉ' }).click()
  await expect(page.getByTestId('session-row').filter({ hasText: 'Nhà anh Tuấn' }).first()).toContainText('Nghỉ')
})

test('đến nhà học sinh: vị trí khớp → gợi ý bắt đầu buổi 1 chạm', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 21.01225, longitude: 105.80035 }) // cạnh Nhà chị Lan (dữ liệu mẫu)
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await page.getByRole('button', { name: 'Tôi đã đến nhà học sinh' }).click()
  const hint = page.getByTestId('geo-hint')
  await expect(hint).toContainText('Nhà chị Lan')
  await hint.getByRole('button', { name: 'Bắt đầu buổi' }).click()
  await expect(page.getByText(/Đã đến nơi \d/)).toBeVisible()
})

test('ở xa mọi nhà → báo không ở gần', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 10.77, longitude: 106.7 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await page.getByRole('button', { name: 'Tôi đã đến nhà học sinh' }).click()
  await expect(page.getByText('Không ở gần nhà học sinh nào')).toBeVisible()
})

const seed = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Chào buổi/ })).toBeVisible()
}

test('chốt 1 chạm ngay trên danh sách → Hoàn tác trả lại như cũ', async ({ page }) => {
  await seed(page)
  const btn = page.getByRole('button', { name: /^Chốt đã dạy/ }).first()
  const label = await btn.getAttribute('aria-label')
  await btn.click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã ghi buổi' })).toBeVisible()
  await expect(page.getByRole('button', { name: label! })).toHaveCount(0)
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(page.getByRole('button', { name: label! })).toHaveCount(1)
})

test('chốt tất cả buổi chờ xác nhận', async ({ page }) => {
  await seed(page)
  // thêm 1 buổi lẻ hôm qua để có ≥ 2 buổi chờ
  await page.getByRole('button', { name: 'Buổi ngoài lịch' }).click()
  const y = new Date(Date.now() - 86400000)
  await page.getByLabel('Ngày').fill(`${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`)
  await page.getByRole('button', { name: 'Thêm buổi', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Chốt tất cả' }).click()
  await expect(page.getByText(/^Chờ xác nhận/)).toHaveCount(0)
})

test('gói trả trước: hiện số buổi còn lại, phiếu gợi ý thu gói mới', async ({ page }) => {
  await seed(page)
  await page.goto('/#/families')
  await page.getByRole('button', { name: /Nhà anh Tuấn/ }).click()
  await expect(page.getByText('Gói đã đóng còn')).toBeVisible()
  await page.getByRole('button', { name: /Phiếu học phí/ }).click()
  await expect(page.getByText(/gói mới 1\.600\.000đ/)).toBeVisible()
  await page.getByRole('tab', { name: 'Nhẹ nhàng' }).click()
  await expect(page.getByTestId('invoice-text')).toContainText('gói 8 buổi tiếp theo')
})

test('báo cáo tháng của bé và thống kê', async ({ page }) => {
  await seed(page)
  await page.goto('/#/families')
  await page.getByRole('button', { name: /Nhà chị Lan/ }).click()
  await page.getByRole('button', { name: /Báo cáo tháng/ }).click()
  await expect(page.getByTestId('report-text')).toContainText('Số buổi học')
  await page.getByRole('button', { name: 'Na', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Na')
  await page.goto('/#/stats')
  await expect(page.getByRole('img', { name: /Biểu đồ thu nhập/ })).toBeVisible()
  await expect(page.getByText('Tỷ lệ nghỉ · 90 ngày qua')).toBeVisible()
})

test('nhật ký: chấm BTVN + nhận xét nhanh được lưu', async ({ page }) => {
  await seed(page)
  await page.getByTestId('session-row').first().click()
  await page.getByRole('tab', { name: 'Nhật ký' }).click()
  const g = page.getByRole('group', { name: /^Bài tập về nhà của/ }).first()
  await g.getByRole('button', { name: 'Làm đủ' }).click()
  await page.getByRole('group', { name: /^Nhận xét nhanh/ }).first().getByRole('button', { name: 'Tiến bộ' }).click()
  await page.getByRole('button', { name: /^Lưu nhật ký/ }).first().click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu nhật ký' })).toBeVisible()
  await expect(g.getByRole('button', { name: 'Làm đủ' })).toHaveAttribute('aria-pressed', 'true')
})

test('lịch kiểu Google Calendar: tuần / tháng / chạm ô trống để thêm buổi', async ({ page }) => {
  await seed(page)
  await tab(page, 'Lịch').click()
  await page.getByRole('tab', { name: 'Tuần' }).click()
  await expect(page.getByTestId('cal-event').first()).toBeVisible()
  await page.locator('[data-testid="cal-event"][aria-label*="Nhà chị Lan"]').first().click()
  await expect(page.getByRole('tab', { name: 'Điểm danh' })).toBeVisible()
  await page.keyboard.press('Escape')
  // chạm ô trống lúc ~8h ngày đầu tuần → mở form thêm buổi đúng giờ
  const col = page.locator('[data-testid^="day-"]').first()
  await col.click({ position: { x: 10, y: 60 } })
  await expect(page.getByLabel('Giờ')).toHaveValue('08:00')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Tháng' }).click()
  await expect(page.getByText(/^Tháng \d+\/\d{4}$/)).toBeVisible()
  await page.getByRole('tab', { name: 'Ngày', exact: true }).click()
  await expect(page.locator('[data-testid^="day-"]')).toHaveCount(1)
})

test('chưa đăng nhập: chỉ thấy màn chào, không vào được app', async ({ page }) => {
  await page.goto('/?gate#/')
  await expect(page.getByRole('button', { name: 'Đăng nhập bằng Google' })).toBeVisible()
  await expect(page.getByText('Hôm nay', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Dùng email và mật khẩu' })).toHaveCount(0)
})

test('màn rộng: menu cạnh trái, danh sách + chi tiết cạnh nhau, hộp thoại giữa màn hình', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  await page.getByRole('button', { name: 'Học sinh', exact: true }).click()
  await expect(page.getByText('Chọn một nhà học sinh')).toBeVisible()
  await page.getByRole('button', { name: /Nhà chị Lan/ }).first().click()
  await expect(page.getByTestId('split-detail').getByRole('heading', { name: 'Nhà chị Lan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Học sinh' })).toBeVisible() // danh sách vẫn còn bên trái
  await page.getByRole('button', { name: 'Lịch', exact: true }).click()
  await page.getByTestId('cal-event').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('lịch cố định: chọn nhanh 3-5-7 → tạo 3 khung cùng giờ', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await student(page, 'Bin', '150k', 'chị Hoa')
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await page.getByRole('button', { name: '+ Đặt lịch dạy hằng tuần' }).click()
  await page.getByLabel('Bắt đầu dạy từ').fill(isoToday())
  await page.getByRole('button', { name: '3-5-7' }).click()
  await page.getByRole('button', { name: 'Lưu lịch 3 buổi/tuần' }).click()
  for (const d of ['Thứ 3', 'Thứ 5', 'Thứ 7']) await expect(page.getByText(new RegExp(`^${d} · 18:00`))).toBeVisible()
})

test('chạm thông báo nhắc: link #/?s= hoặc #/?slot=&d= mở đúng buổi', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dùng thử với dữ liệu mẫu' }).click()
  // dữ liệu ghi xuống máy ngay sau khi vẽ xong (không đồng bộ) → chờ có rồi mới đọc
  const read = () => page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('pinlesson.db') || '{"sessions":[]}')
    return db.sessions.find((x: { slotId?: string; status: string }) => x.slotId && x.status === 'planned') ?? null
  })
  await expect.poll(read).not.toBeNull()
  const s = (await read())!
  // bảng buổi học (điện thoại: bảng trượt, máy tính: hộp thoại) có nút "Nghỉ buổi này"
  const sheet = page.getByRole('button', { name: 'Nghỉ buổi này' })
  await page.goto(`/#/?s=${s.id}`)
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(page).not.toHaveURL(/s=/)
  await page.goto(`/#/?slot=${s.slotId}&d=${s.slotDate}`)
  await expect(sheet).toBeVisible()
})

test('gói trả trước: tự nhập số buổi, nút gợi ý chỉ để chọn nhanh', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await student(page, 'Bin', '200k', 'chị Hoa')
  await page.getByText('Tuỳ chọn khác', { exact: true }).click()
  await page.getByRole('button', { name: /Đóng trước theo gói/ }).click()
  const box = page.getByLabel('Số buổi mỗi gói')
  await expect(box).toHaveValue('8')
  await page.getByRole('button', { name: '12 buổi' }).click()
  await expect(box).toHaveValue('12')
  await box.fill('9')
  await expect(page.getByText(/1 gói ≈ 1\.800\.000đ/)).toBeVisible()
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await expect(page.getByText(/Gói 9 buổi/)).toBeVisible()
})

test('lịch bắt đầu từ ngày đã qua: tạo đủ buổi từ ngày đó, hỏi chốt nhanh', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await student(page, 'Bin', '150k', 'chị Hoa')
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await page.getByRole('button', { name: '+ Đặt lịch dạy hằng tuần' }).click()
  const d = new Date(); d.setDate(d.getDate() - 70)
  const from = d.toLocaleDateString('en-CA')
  await page.getByLabel('Bắt đầu dạy từ').fill(from)
  await page.getByRole('button', { name: '3-5-7' }).click()
  await page.getByRole('button', { name: 'Lưu lịch 3 buổi/tuần' }).click()
  // 70 ngày × 3 buổi/tuần ≈ 30 buổi đã qua (trước đây chỉ tạo bù 31 ngày ≈ 13 buổi)
  await expect(page.getByText(/buổi đã qua chưa chốt/)).toBeVisible()
  const n = Number((await page.getByText(/buổi đã qua chưa chốt/).textContent())!.match(/\d+/)![0])
  expect(n).toBeGreaterThanOrEqual(28)
  await page.getByText('Đã dạy hết').click()
  await expect(page.getByText(`Đã chốt ${n} buổi`)).toBeVisible()
  await expect.poll(() => page.evaluate((f) => JSON.parse(localStorage.getItem('pinlesson.db')!).sessions
    .filter((s: { date: string; status: string }) => s.date >= f && s.date < new Date().toLocaleDateString('en-CA') && s.status === 'planned').length, from)).toBe(0)
})

test('lớp nhóm: 3 nhà học chung giờ → 1 ô "Lớp 3 bé" trên lịch, chốt cả lớp 1 lần', async ({ page }) => {
  await page.goto('/')
  for (const [mom, kid] of [['chị Hoa', 'Bin'], ['anh Nam', 'Su'], ['cô Mai', 'Ti']]) {
    await page.goto('/#/family/new')
    await student(page, kid, '100k', mom)
    await todayPlan(page)
    await page.getByRole('button', { name: 'Lưu học sinh' }).click()
    await expect(page.getByRole('heading', { name: kid })).toBeVisible()
  }
  await page.goto('/#/schedule')
  await page.getByRole('tab', { name: '3 ngày' }).click()
  const today = page.getByTestId('day-' + new Date().toLocaleDateString('en-CA'))
  await expect(today.getByTestId('cal-event')).toHaveCount(0)
  await expect(today.getByTestId('cal-group')).toHaveCount(1)
  await expect(today.getByTestId('cal-group')).toContainText('Lớp 3 bé')
  await today.getByTestId('cal-group').click()
  const sheet = page.getByTestId('group-sheet')
  await expect(sheet.getByTestId('session-row')).toHaveCount(3)
  await sheet.getByRole('button', { name: 'Chốt cả lớp (3 nhà)' }).click()
  await expect(page.getByText('Đã chốt cả lớp · 3 nhà')).toBeVisible()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pinlesson.db')!).sessions
    .filter((s: { date: string; status: string }) => s.date === new Date().toLocaleDateString('en-CA') && s.status === 'done').length)).toBe(3)
})

test('logo mới: iPhone đã cài từ trước thấy hướng dẫn cài lại 1 lần, mới cài thì không', async ({ browser }) => {
  const iphone = async (old: boolean) => {
    const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', viewport: { width: 390, height: 844 } })
    await ctx.addInitScript((old) => {
      Object.defineProperty(navigator, 'standalone', { get: () => true })
      if (old && !sessionStorage.getItem('seeded')) { localStorage.setItem('pinlesson.device', 'abc'); sessionStorage.setItem('seeded', '1') }
    }, old)
    return ctx.newPage()
  }
  const p = await iphone(true)
  await p.goto('/')
  await expect(p.getByTestId('logo-notice')).toBeVisible()
  await p.getByRole('button', { name: 'Đã hiểu' }).click()
  await p.reload()
  await expect(p.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(p.getByTestId('logo-notice')).toHaveCount(0)

  const fresh = await iphone(false)
  await fresh.goto('/')
  await expect(fresh.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(fresh.getByTestId('logo-notice')).toHaveCount(0)
})

test('1 học sinh học 2 môn, giá riêng từng môn; tên tự đặt theo tên bé; chuyển từ sổ cũ', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await page.getByLabel('Tên học sinh').fill('Minh')
  await page.getByLabel('Học phí mỗi buổi').fill('400k')
  await page.getByLabel('Môn 1', { exact: true }).fill('Toán')
  await page.getByTestId('plan').getByRole('button', { name: 'T2', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm môn khác' }).click()
  await page.getByLabel('Môn 2', { exact: true }).fill('Anh')
  await page.getByTestId('plan').nth(1).getByRole('button', { name: 'T6', exact: true }).click()
  await page.getByLabel('Học phí/buổi môn Anh').fill('300k')
  await page.getByRole('group', { name: 'Bắt đầu dạy từ' }).getByRole('button', { name: 'Hôm nay' }).click()
  await page.getByText('Chuyển từ sổ cũ').click()
  await page.getByRole('button', { name: 'Còn nợ' }).click()
  await page.getByLabel('Còn nợ bao nhiêu').fill('500k')
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await expect(page.getByRole('heading', { name: 'Minh' })).toBeVisible()
  await expect(page.getByText(/^Thứ 2 · 18:00–19:30 · Toán/)).toBeVisible()
  await expect(page.getByText(/^Thứ 6 · 18:00–19:30 · Anh/)).toBeVisible()
  await expect(page.getByText('Minh 400.000đ · 1h30')).toBeVisible()
  await expect(page.getByText('Minh 300.000đ · 1h30')).toBeVisible()
  await page.getByRole('button', { name: /Phiếu học phí/ }).click()
  await expect(page.getByTestId('statement')).toContainText('500.000đ')
})
