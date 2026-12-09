// Gộp supabase/functions/remind/main.ts + src/lib/* thành 1 file index.ts để dán vào Supabase Dashboard.
// Chạy: npm run build:remind
import { build } from 'rolldown'
import { fileURLToPath } from 'node:url'

const r = (p) => fileURLToPath(new URL(p, import.meta.url))

await build({
  input: r('../supabase/functions/remind/main.ts'),
  resolve: { alias: { '@': r('../src') } },
  external: [/^npm:/, /^jsr:/],
  platform: 'neutral',
  output: {
    file: r('../supabase/functions/remind/index.ts'),
    format: 'esm',
    banner: '// @ts-nocheck\n// FILE TỰ SINH bằng `npm run build:remind` từ main.ts. Đừng sửa tay: sửa main.ts hoặc src/lib/reminders.ts rồi build lại.',
  },
})
console.log('Đã tạo supabase/functions/remind/index.ts')
