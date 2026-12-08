// Windows: nếu thư mục mở dạng "d:\..." (chữ thường), vitest nạp chính nó 2 lần
// → "Cannot read properties of undefined (reading 'config')". Chạy lại với ổ đĩa viết hoa.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase())
const bin = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url)).replace(/^[a-z]:/, (d) => d.toUpperCase())
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(r.status ?? 1)
