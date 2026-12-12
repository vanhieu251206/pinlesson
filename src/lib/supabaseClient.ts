import { createClient } from '@supabase/supabase-js'
import { supabaseKey, supabaseUrl } from '@/lib/supabase'

/**
 * Client Supabase thật (thư viện ~57KB gzip). Chỉ import trực tiếp ở trang đã tách riêng (Admin…);
 * còn lại dùng sb() trong lib/supabase để tải sau, không làm chậm lúc mở app.
 */
export const supabase = createClient(supabaseUrl || 'http://localhost', supabaseKey || 'missing', {
  // PKCE: Google trả về ?code=… ; tự đổi lấy phiên trong consumeOAuthRedirect() (HashRouter không hợp với token ở #)
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
})
