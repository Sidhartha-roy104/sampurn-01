// Sampūrṇ Supabase configuration.
// runtime-config.js is generated from .env.example before the app scripts load.
const SUPABASE_URL = window.__SUPABASE_URL__ || '';
const SUPABASE_PUBLISHABLE_KEY = window.__SUPABASE_PUBLISHABLE_KEY__ || '';

if (!window.supabase) throw new Error('Supabase SDK failed to load.');
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error('Supabase configuration is missing. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.');

const supabaseClient = window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  }
});

const sb = supabaseClient;
