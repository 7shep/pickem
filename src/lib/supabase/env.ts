const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const supabaseEnv = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
  configured: supabaseUrl.length > 0 && supabaseAnonKey.length > 0,
}

export function getSupabaseConfigSummary() {
  if (!supabaseEnv.configured) {
    return 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.'
  }

  return `Connected to ${supabaseEnv.url}`
}
