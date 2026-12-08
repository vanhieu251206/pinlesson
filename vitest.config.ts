import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// Config riêng cho unit test: chỉ cần alias, không nạp plugin PWA/Tailwind.
// Chạy qua `npm test` (scripts/vitest.mjs) để tránh lỗi ổ đĩa chữ thường trên Windows.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['src/**/*.test.ts'] },
})
