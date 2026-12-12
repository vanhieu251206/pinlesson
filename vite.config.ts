import { type Plugin, defineConfig, loadEnv } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'

const base = process.env.BASE_PATH || '/'

/** Content-Security-Policy dạng <meta> (GitHub Pages không cho đặt header). Chỉ chèn khi build: bản dev cần script inline cho HMR. */
function csp(supabaseUrl: string): Plugin {
  const sb = supabaseUrl ? new URL(supabaseUrl).origin : ''
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://img.vietqr.io https://*.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self' https://img.vietqr.io ${sb} ${sb.replace('https://', 'wss://')}`.trim(),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  }
}

export default defineConfig(({ mode }) => ({
  base,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5180 },
  build: {
    rolldownOptions: {
      output: {
        // thư viện ít đổi để file riêng: cập nhật app chỉ phải tải lại phần code của mình
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/ },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'vendor-ui', test: /node_modules[\\/](konsta|lucide-react|@number-flow|number-flow)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    csp(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''),
    // React Compiler: tự memo component (thay useMemo/memo tay). Phải đứng trước react()
    babel({ presets: [reactCompilerPreset()] }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Pinlesson',
        short_name: 'Pinlesson',
        description: 'Tự ghi buổi dạy, tính học phí cho gia sư',
        lang: 'vi',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4f6fb',
        theme_color: '#4f46e5',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      // push-sw.js: nhận thông báo nhắc buổi dạy (public/push-sw.js)
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], navigateFallback: 'index.html', importScripts: ['push-sw.js'] },
    }),
  ],
}))
