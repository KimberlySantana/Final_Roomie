import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const hasPlaceholderKey = publishableKey?.startsWith('replace-with-') ?? false
export const isSupabaseConfigured = Boolean(supabaseUrl && publishableKey && !hasPlaceholderKey)

// The app can run in demo mode without environment variables. Once .env.local
// is configured, this client is ready for the future Auth/Data API work.
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, publishableKey!)
  : null
