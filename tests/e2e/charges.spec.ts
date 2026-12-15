import { expect, test } from '@playwright/test'

test('khoản phát sinh + sửa khoản tiền đã ghi trên phiếu học phí', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm học sinh' }).click()
  await page.getByLabel('Xưng hô').fill('chị Linh')
  await page.getByLabel('Tên học sinh').fill('Tuệ Mẫn')
  await page.getByLabel('Học phí mỗi buổi').fill('150k')
  await page.getByText('Tuỳ chọn khác', { exact: true }).click()
  await page.getByRole('button', { name: /Thu cuối kỳ/ }).click()
  await page.getByRole('button', { name: 'Lưu học sinh' }).click()
  await expect(page.getByRole('heading', { name: 'Tuệ Mẫn' })).toBeVisible()
  await page.screenshot({ path: 'test-results/charges-family.png' })

  // Thêm khoản phát sinh từ trang Nhà
  await page.getByRole('button', { name: 'Khoản phát sinh' }).click()
  await page.getByRole('button', { name: 'In đề cương' }).click()
  await page.getByLabel('Số tiền', { exact: true }).fill('30k')
  await page.getByRole('button', { name: 'Thêm vào phiếu' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã thêm In đề cương 30.000đ' })).toBeVisible()

  // Phiếu học phí có dòng phát sinh
  await page.getByText('Phiếu học phí').first().click()
  await expect(page.getByTestId('statement')).toContainText('In đề cương')
  await expect(page.getByTestId('closing')).toHaveText('30.000đ')
  await expect(page.getByTestId('invoice-text')).toContainText('In đề cương: 30.000đ')

  // Ghi nhầm 60k rồi sửa thành 30k
  await page.getByRole('button', { name: 'Ghi nhận phụ huynh đã trả' }).click()
  await page.getByLabel('Số tiền nhận').fill('60k')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByTestId('closing')).toHaveText('30.000đ') // dư 30k
  await expect(page.getByText('Dư sang tháng sau')).toBeVisible()
  await expect(page.getByLabel('Số tiền nhận')).toHaveCount(0) // chờ sheet cũ đóng hẳn
  await page.getByTestId('pay-row').click()
  await page.getByLabel('Số tiền nhận').fill('30k')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByText('Đã thanh toán đủ').first()).toBeVisible()

  // Sửa khoản phát sinh thành 50k → còn thiếu 20k
  await expect(page.getByLabel('Số tiền nhận')).toHaveCount(0)
  await page.getByTestId('bill-line').filter({ hasText: 'In đề cương' }).click()
  await page.getByLabel('Số tiền', { exact: true }).fill('50k')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByTestId('closing')).toHaveText('20.000đ')
  await page.screenshot({ path: 'test-results/charges-statement.png', fullPage: true })
})
